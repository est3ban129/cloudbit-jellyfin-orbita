using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using MediaBrowser.Common.Net;
using MediaBrowser.Controller.Configuration;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.CloudbitOrbita.Web;

/// <summary>
/// Reescribe al servir <c>index.html</c> y <c>config.json</c> de jellyfin-web con un
/// middleware delante del resto del pipeline. No escribe nada en disco. Es defensivo:
/// solo toca un 200 GET con el tipo esperado y ante un error propio sirve los bytes originales.
/// </summary>
public sealed class FiltroInyeccion : IStartupFilter
{
    private static int _registrado;

    private readonly IServerConfigurationManager _configuracion;
    private readonly ILogger<FiltroInyeccion> _log;

    /// <summary>Initializes a new instance of the <see cref="FiltroInyeccion"/> class.</summary>
    /// <param name="configuracion">Configuración del servidor.</param>
    /// <param name="log">Logger.</param>
    public FiltroInyeccion(IServerConfigurationManager configuracion, ILogger<FiltroInyeccion> log)
    {
        _configuracion = configuracion;
        _log = log;
    }

    /// <inheritdoc />
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
    {
        return app =>
        {
            var baseUrl = LeerBaseUrl();
            app.Use((ctx, siguiente) => Procesar(ctx, siguiente, baseUrl, _log));
            next(app);
        };
    }

    /// <summary>Núcleo del middleware (interno para poder probarlo).</summary>
    /// <param name="ctx">Contexto HTTP.</param>
    /// <param name="siguiente">Resto del pipeline.</param>
    /// <param name="baseUrl">BaseUrl del servidor.</param>
    /// <param name="log">Logger.</param>
    /// <returns>Tarea.</returns>
    internal static async Task Procesar(HttpContext ctx, RequestDelegate siguiente, string baseUrl, ILogger log)
    {
        var req = ctx.Request;
        var ruta = req.PathBase.Add(req.Path).Value;
        var esIndex = Inyeccion.EsIndex(ruta, baseUrl);
        var esConfig = !esIndex && Inyeccion.EsConfig(ruta, baseUrl);
        if (!HttpMethods.IsGet(req.Method) || (!esIndex && !esConfig))
        {
            await siguiente(ctx).ConfigureAwait(false);
            return;
        }

        // Se pide un 200 completo y sin comprimir, que se pueda reescribir.
        req.Headers.Remove("Accept-Encoding");
        req.Headers.Remove("Range");
        req.Headers.Remove("If-Range");
        req.Headers.Remove("If-None-Match");
        req.Headers.Remove("If-Modified-Since");

        var resp = ctx.Response;
        var cuerpoOriginal = resp.Body;
        using var buffer = new MemoryStream();
        resp.Body = buffer;
        try
        {
            await siguiente(ctx).ConfigureAwait(false);
        }
        finally
        {
            // Un fallo de abajo no es nuestro: se devuelve el flujo real y se propaga.
            resp.Body = cuerpoOriginal;
        }

        var original = buffer.ToArray();
        byte[]? nuevo = null;
        try
        {
            var tipo = resp.ContentType ?? string.Empty;
            var tipoEsperado = esIndex ? "text/html" : "application/json";
            if (!resp.HasStarted
                && resp.StatusCode == StatusCodes.Status200OK
                && tipo.Contains(tipoEsperado, StringComparison.OrdinalIgnoreCase))
            {
                var texto = new UTF8Encoding(false).GetString(original);
                var resultado = esIndex ? Inyeccion.AnadirAIndex(texto, Plugin.Instance?.Configuration?.TemaOrbita ?? true, LogoEnLinea(log)) : Inyeccion.AnadirAConfig(texto);
                if (resultado is not null && !string.Equals(texto, resultado, StringComparison.Ordinal))
                {
                    nuevo = new UTF8Encoding(false).GetBytes(resultado);
                    resp.ContentLength = nuevo.Length;
                    resp.Headers.Remove("ETag");
                    resp.Headers.Remove("Last-Modified");
                    resp.Headers.Remove("Accept-Ranges");
                    resp.Headers.CacheControl = "no-store, no-cache, must-revalidate";
                    resp.Headers.Pragma = "no-cache";
                    resp.Headers.Expires = "0";

                    if (Interlocked.Exchange(ref _registrado, 1) == 0)
                    {
                        log.LogInformation("CloudbitOrbita: inyección al vuelo activa ({Que})", esIndex ? "index.html" : "config.json");
                    }
                }
            }
        }
        catch (Exception ex)
        {
            if (nuevo is not null && !resp.HasStarted)
            {
                resp.ContentLength = original.Length;
            }

            nuevo = null;
            log.LogWarning(ex, "CloudbitOrbita: no se pudo reescribir la respuesta; se sirve la original");
        }

        var salida = nuevo ?? original;
        if (salida.Length > 0)
        {
            await cuerpoOriginal.WriteAsync(salida, ctx.RequestAborted).ConfigureAwait(false);
        }
    }

    private string LeerBaseUrl()
    {
        try
        {
            return _configuracion.GetNetworkConfiguration().BaseUrl ?? string.Empty;
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "CloudbitOrbita: no se pudo leer el BaseUrl; se asume vacío");
            return string.Empty;
        }
    }

    private static string? LogoEnLinea(ILogger log)
    {
        try
        {
            return Api.PaqueteWeb.LogoMiniDatos(typeof(FiltroInyeccion).Assembly);
        }
        catch (Exception ex)
        {
            // Sin logo en línea el index sigue igual que antes: nunca se rompe por esto.
            log.LogWarning(ex, "CloudbitOrbita: no se pudo leer el logo pequeño");
            return null;
        }
    }
}
