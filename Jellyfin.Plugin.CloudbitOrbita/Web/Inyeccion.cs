using System;
using System.Text.RegularExpressions;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Jellyfin.Plugin.CloudbitOrbita.Web;

/// <summary>
/// Reescritura pura (sin disco ni red) de <c>index.html</c> y <c>config.json</c> de jellyfin-web.
/// Nunca falla: con una entrada que no sirve devuelve el original (o null en la configuración).
/// </summary>
public static class Inyeccion
{
    /// <summary>Marca de inicio del bloque inyectado.</summary>
    public const string Inicio = "<!-- BEGIN Jellyfin.Plugin.CloudbitOrbita -->";

    /// <summary>Marca de fin del bloque inyectado.</summary>
    public const string Fin = "<!-- END Jellyfin.Plugin.CloudbitOrbita -->";

    /// <summary>Nombre del plugin de ventana que jellyfin-web carga desde config.json.</summary>
    public const string NombreVentana = "CloudbitOrbita";

    private const string Ruta = "../CloudbitOrbita/orbita.js";

    private const string RutaCss = "../CloudbitOrbita/orbita.css";

    private const string RutaLogo = "../CloudbitOrbita/logo.png";

    private const string RutaTema = "../CloudbitOrbita/tema.css";

    private const string RutaFuente = "../CloudbitOrbita/inter-latin.woff2";

    private static readonly Regex DatosValidos = new("^data:image/(webp|png);base64,[A-Za-z0-9+/]+=*$", RegexOptions.CultureInvariant);

    /// <summary>
    /// Estilo mínimo escrito en el propio html, que no pide nada al servidor: con Jellyfin
    /// arrancando o caído, jellyfin-web pinta «Servidor no disponible» con su icono y su
    /// gris, y las hojas del plugin no llegan. Aquí va el logo cb (en línea) en lugar del
    /// icono de Jellyfin allá donde salga y, con el tema, el fondo y el texto del tema en
    /// esa página.
    /// </summary>
    /// <param name="logoDatos">Logo como data URI (WebP o PNG en base64); otra cosa no se escribe.</param>
    /// <param name="conTema">Si van también los colores del tema.</param>
    /// <returns>La etiqueta style, o vacío.</returns>
    public static string EstiloCritico(string? logoDatos, bool conTema)
    {
        if (string.IsNullOrEmpty(logoDatos) || !DatosValidos.IsMatch(logoDatos))
        {
            return string.Empty;
        }

        var css = "img[src*=\"icon-transparent\"]{content:url(\"" + logoDatos + "\");object-fit:contain}"
                  + "#reactRoot>.splashLogo{background-image:url(\"" + logoDatos + "\")}";
        if (conTema)
        {
            css += "html:has(#connectionErrorPage:not(.hide)),html:has(#connectionErrorPage:not(.hide)) body"
                   + "{background-color:#070b12;color:#edf6ff}"
                   + "#connectionErrorPage{background-color:#070b12;color:#edf6ff;"
                   + "font-family:\"Orbita Inter\",\"Inter Variable\",Inter,system-ui,sans-serif}"
                   + "#connectionErrorPage p{color:#b9c5d5}";
        }

        return "<style id=\"cb-orbita-critico\">" + css + "</style>\n";
    }

    /// <summary>
    /// Hoja de estilos y precarga del logo, escritas en el html: una hoja que pone el
    /// parser bloquea el primer pintado (una añadida por script no), así que el splash
    /// y la cabecera salen ya con el logo cb y no con el de Jellyfin un instante.
    /// El id es el que busca arranque.js para no añadirla otra vez.
    /// </summary>
    /// <param name="v">Versión del plugin (se omite de la URL si es null).</param>
    /// <param name="conTema">Si va también el tema Órbita (antes, para que la hoja del carrusel mande).</param>
    /// <returns>Las etiquetas link.</returns>
    public static string EtiquetasEstilo(Version? v, bool conTema = true)
        => (conTema
               ? "<link id=\"cb-orbita-tema\" rel=\"stylesheet\" href=\"" + RutaTema + SufijoVersion(v) + "\">\n"
                 + "<link rel=\"preload\" as=\"font\" type=\"font/woff2\" crossorigin href=\"" + RutaFuente + "\">\n"
               : string.Empty)
           + "<link id=\"cb-orbita-css\" rel=\"stylesheet\" href=\"" + RutaCss + SufijoVersion(v) + "\">\n"
           + "<link rel=\"preload\" as=\"image\" href=\"" + RutaLogo + "\">";

    /// <summary>
    /// Etiqueta del script, con URL relativa a /web/. Sin defer a propósito: tiene que
    /// ejecutarse antes que los bundles diferidos para que window.CloudbitOrbita exista.
    /// </summary>
    /// <param name="v">Versión del plugin (se omite de la URL si es null).</param>
    /// <returns>La etiqueta script.</returns>
    public static string EtiquetaScript(Version? v)
        => v is null
            ? "<script src=\"" + Ruta + "\"></script>"
            : "<script src=\"" + Ruta + "?v=" + v + "\"></script>";

    /// <summary>
    /// Deja el bloque del plugin una sola vez justo antes del primer cierre de head.
    /// </summary>
    /// <param name="html">Contenido de index.html.</param>
    /// <param name="conTema">Si se escribe también el tema Órbita.</param>
    /// <param name="logoDatos">Logo en línea para <see cref="EstiloCritico"/>; null = sin él.</param>
    /// <returns>El html con el bloque, o sin él si no hay cierre de head.</returns>
    public static string AnadirAIndex(string html, bool conTema = true, string? logoDatos = null)
    {
        if (string.IsNullOrEmpty(html))
        {
            return html;
        }

        var limpio = Quitar(html);
        var i = limpio.IndexOf("</head>", StringComparison.OrdinalIgnoreCase);
        if (i < 0)
        {
            return limpio;
        }

        var v = typeof(Inyeccion).Assembly.GetName().Version;
        var bloque = Inicio + "\n" + EstiloCritico(logoDatos, conTema) + EtiquetasEstilo(v, conTema) + "\n" + EtiquetaScript(v) + "\n" + Fin + "\n";
        return limpio.Substring(0, i) + bloque + limpio.Substring(i);
    }

    /// <summary>
    /// Añade el plugin de ventana al final de <c>plugins</c>, una sola vez.
    /// </summary>
    /// <param name="json">Contenido de config.json.</param>
    /// <returns>El JSON nuevo, o null si no es un objeto con <c>plugins</c> array.</returns>
    public static string? AnadirAConfig(string json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return null;
        }

        try
        {
            if (JsonNode.Parse(json) is not JsonObject obj || obj["plugins"] is not JsonArray plugins)
            {
                return null;
            }

            foreach (var p in plugins)
            {
                if (p is JsonValue v && v.TryGetValue<string>(out var s) && s == NombreVentana)
                {
                    // Ya está: no hay nada que cambiar, se sirve el original.
                    return null;
                }
            }

            plugins.Add(NombreVentana);
            return obj.ToJsonString();
        }
        catch (Exception)
        {
            return null;
        }
    }

    /// <summary>Whether the path is the web client's index page.</summary>
    /// <param name="ruta">Ruta completa de la petición.</param>
    /// <param name="baseUrl">BaseUrl del servidor.</param>
    /// <returns>True para el index.</returns>
    public static bool EsIndex(string? ruta, string? baseUrl)
    {
        if (string.IsNullOrEmpty(ruta))
        {
            return false;
        }

        var p = Prefijo(baseUrl);
        return ruta.Equals(p, StringComparison.OrdinalIgnoreCase)
               || ruta.Equals(p + "/", StringComparison.OrdinalIgnoreCase)
               || ruta.Equals(p + "/index.html", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>Whether the path is the web client's config.json.</summary>
    /// <param name="ruta">Ruta completa de la petición.</param>
    /// <param name="baseUrl">BaseUrl del servidor.</param>
    /// <returns>True para config.json.</returns>
    public static bool EsConfig(string? ruta, string? baseUrl)
        => !string.IsNullOrEmpty(ruta) && ruta.Equals(Prefijo(baseUrl) + "/config.json", StringComparison.OrdinalIgnoreCase);

    private static string SufijoVersion(Version? v) => v is null ? string.Empty : "?v=" + v;

    private static string Prefijo(string? baseUrl)
    {
        var b = baseUrl?.Trim().Trim('/') ?? string.Empty;
        return b.Length == 0 ? "/web" : "/" + b + "/web";
    }

    private static string Quitar(string html)
    {
        while (true)
        {
            var ini = html.IndexOf(Inicio, StringComparison.Ordinal);
            if (ini < 0)
            {
                return html;
            }

            var fin = html.IndexOf(Fin, ini, StringComparison.Ordinal);
            if (fin < 0)
            {
                // Marca suelta sin cierre: se quita solo ella, nunca el resto de la página.
                fin = ini + Inicio.Length;
            }
            else
            {
                fin += Fin.Length;
            }

            if (fin < html.Length && html[fin] == '\n')
            {
                fin++;
            }

            html = html.Substring(0, ini) + html.Substring(fin);
        }
    }
}
