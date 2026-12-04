using System;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using Jellyfin.Plugin.CloudbitOrbita.Web;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Jellyfin.Plugin.CloudbitOrbita.Tests;

public class FiltroInyeccionTests
{
    private const string Html = "<html><head><title>x</title></head><body></body></html>";
    private const string Json = "{\"plugins\":[\"a/b\"],\"menuLinks\":[]}";

    private static DefaultHttpContext Ctx(string metodo, string ruta)
    {
        var c = new DefaultHttpContext();
        c.Request.Method = metodo;
        c.Request.Path = ruta;
        c.Response.Body = new MemoryStream();
        return c;
    }

    private static RequestDelegate Sig(int estado, string? tipo, byte[] cuerpo, Action<HttpContext>? extra = null)
        => async c =>
        {
            c.Response.StatusCode = estado;
            if (tipo is not null)
            {
                c.Response.ContentType = tipo;
            }

            extra?.Invoke(c);
            if (cuerpo.Length > 0)
            {
                await c.Response.Body.WriteAsync(cuerpo);
            }
        };

    private static byte[] B(string s) => Encoding.UTF8.GetBytes(s);

    private static byte[] Salida(HttpContext c) => ((MemoryStream)c.Response.Body).ToArray();

    private static Task Run(HttpContext c, RequestDelegate s)
        => FiltroInyeccion.Procesar(c, s, string.Empty, NullLogger.Instance);

    [Fact]
    public async Task Middleware_IndexReescrito_NoStore()
    {
        var c = Ctx("GET", "/web/index.html");
        await Run(c, Sig(200, "text/html", B(Html), x => x.Response.Headers.ETag = "\"abc\""));
        var cuerpo = Salida(c);
        Assert.Contains(Inyeccion.Inicio, Encoding.UTF8.GetString(cuerpo));
        Assert.StartsWith("no-store", c.Response.Headers.CacheControl.ToString());
        Assert.False(c.Response.Headers.ContainsKey("ETag"));
        Assert.Equal(cuerpo.Length, c.Response.ContentLength);
    }

    [Fact]
    public async Task Middleware_Config_AnadePlugin()
    {
        var c = Ctx("GET", "/web/config.json");
        await Run(c, Sig(200, "application/json", B(Json)));
        var t = Encoding.UTF8.GetString(Salida(c));
        Assert.Contains("\"CloudbitOrbita\"]", t.Replace(" ", string.Empty));
    }

    [Fact]
    public async Task Middleware_304_PasaIntacto()
    {
        var c = Ctx("GET", "/web/index.html");
        await Run(c, Sig(304, null, Array.Empty<byte>()));
        Assert.Empty(Salida(c));
        Assert.Equal(304, c.Response.StatusCode);
    }

    [Fact]
    public async Task Middleware_OtraRuta_NoTocada()
    {
        var c = Ctx("GET", "/web/main.js");
        c.Request.Headers.AcceptEncoding = "gzip";
        string? visto = null;
        var datos = B("console.log(1)");
        await Run(c, Sig(200, "application/javascript", datos, x => visto = x.Request.Headers.AcceptEncoding.ToString()));
        Assert.Equal(datos, Salida(c));
        Assert.Equal("gzip", visto);
    }

    [Fact]
    public async Task Middleware_Post_NoTocado()
    {
        var c = Ctx("POST", "/web/index.html");
        var datos = B(Html);
        await Run(c, Sig(200, "text/html", datos));
        Assert.Equal(datos, Salida(c));
    }

    [Fact]
    public async Task Middleware_ConfigRoto_SirveOriginal()
    {
        var c = Ctx("GET", "/web/config.json");
        var datos = B("{no es json");
        await Run(c, Sig(200, "application/json", datos));
        Assert.Equal(datos, Salida(c));
    }

    [Fact]
    public async Task Middleware_ConservaCambiosDeOtroPlugin()
    {
        var c = Ctx("GET", "/web/index.html");
        var otro = "<html><head><!-- BEGIN Jellyfin.Plugin.StreamLimit --><script src=\"x.js\"></script><!-- END Jellyfin.Plugin.StreamLimit --></head><body></body></html>";
        await Run(c, Sig(200, "text/html; charset=utf-8", B(otro)));
        var t = Encoding.UTF8.GetString(Salida(c));
        Assert.Contains("BEGIN Jellyfin.Plugin.StreamLimit", t);
        Assert.Contains(Inyeccion.Inicio, t);
    }

    [Fact]
    public async Task Middleware_ExcepcionDelSiguiente_SePropaga()
    {
        var c = Ctx("GET", "/web/index.html");
        var original = c.Response.Body;
        await Assert.ThrowsAsync<InvalidOperationException>(
            () => Run(c, _ => throw new InvalidOperationException("boom")));
        Assert.Same(original, c.Response.Body);
    }
}
