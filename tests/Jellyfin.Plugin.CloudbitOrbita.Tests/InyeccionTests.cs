using System;
using System.Linq;
using System.Text.Json;
using Jellyfin.Plugin.CloudbitOrbita.Web;
using Xunit;

namespace Jellyfin.Plugin.CloudbitOrbita.Tests;

public class InyeccionTests
{
    private const string Html = "<html><head><title>x</title></head><body></body></html>";

    [Fact]
    public void Index_AnadeAntesDeHead()
    {
        var r = Inyeccion.AnadirAIndex(Html);
        Assert.True(r.IndexOf(Inyeccion.Inicio, StringComparison.Ordinal) < r.IndexOf("</head>", StringComparison.Ordinal));
        Assert.Contains("../CloudbitOrbita/orbita.js?v=", r);
    }

    [Fact]
    public void Index_Idempotente() =>
        Assert.Equal(Inyeccion.AnadirAIndex(Html), Inyeccion.AnadirAIndex(Inyeccion.AnadirAIndex(Html)));

    [Fact]
    public void Index_SinHead_NoCambia() => Assert.Equal("<p>x</p>", Inyeccion.AnadirAIndex("<p>x</p>"));

    [Fact]
    public void Index_ConservaBloqueDeOtroPlugin()
    {
        var otro = Html.Replace("</body>", "<!-- BEGIN Jellyfin.Plugin.StreamLimit -->x<!-- END Jellyfin.Plugin.StreamLimit --></body>", StringComparison.Ordinal);
        Assert.Contains("BEGIN Jellyfin.Plugin.StreamLimit", Inyeccion.AnadirAIndex(otro));
    }

    [Fact]
    public void Index_InicioSinFin_ConservaElResto()
    {
        var roto = "<html><head><!-- BEGIN Jellyfin.Plugin.CloudbitOrbita -->\n<title>x</title></head><body>cuerpo</body></html>";
        var r = Inyeccion.AnadirAIndex(roto);
        Assert.Contains("<title>x</title>", r);
        Assert.EndsWith("</head><body>cuerpo</body></html>", r);
        Assert.Contains(Inyeccion.Fin, r);
        Assert.Equal(r, Inyeccion.AnadirAIndex(r));
    }

    [Fact]
    public void Index_HeadEnMayusculas()
    {
        var r = Inyeccion.AnadirAIndex("<HEAD></HEAD><body></body>");
        Assert.True(r.IndexOf(Inyeccion.Inicio, StringComparison.Ordinal) < r.IndexOf("</HEAD>", StringComparison.Ordinal));
    }

    [Fact]
    public void Index_HojaYLogoAntesDelScript()
    {
        var r = Inyeccion.AnadirAIndex(Html);
        var hoja = r.IndexOf("<link id=\"cb-orbita-css\" rel=\"stylesheet\" href=\"../CloudbitOrbita/orbita.css?v=", StringComparison.Ordinal);
        var logo = r.IndexOf("<link rel=\"preload\" as=\"image\" href=\"../CloudbitOrbita/logo.png\">", StringComparison.Ordinal);
        var script = r.IndexOf("../CloudbitOrbita/orbita.js", StringComparison.Ordinal);
        Assert.True(hoja > r.IndexOf(Inyeccion.Inicio, StringComparison.Ordinal));
        Assert.True(logo > hoja);
        Assert.True(script > logo);
        Assert.True(r.IndexOf(Inyeccion.Fin, StringComparison.Ordinal) > script);
    }

    [Fact]
    public void Index_TemaAntesDeLaHojaDelCarrusel()
    {
        var r = Inyeccion.AnadirAIndex(Html);
        var tema = r.IndexOf("<link id=\"cb-orbita-tema\" rel=\"stylesheet\" href=\"../CloudbitOrbita/tema.css?v=", StringComparison.Ordinal);
        Assert.True(tema > 0);
        Assert.True(tema < r.IndexOf("cb-orbita-css", StringComparison.Ordinal));
        Assert.Contains("<link rel=\"preload\" as=\"font\" type=\"font/woff2\" crossorigin href=\"../CloudbitOrbita/inter-latin.woff2\">", r, StringComparison.Ordinal);
    }

    [Fact]
    public void Index_SinTema_NoLoEscribe()
    {
        var r = Inyeccion.AnadirAIndex(Html, conTema: false);
        Assert.DoesNotContain("tema.css", r, StringComparison.Ordinal);
        Assert.DoesNotContain("woff2", r, StringComparison.Ordinal);
        Assert.Contains("cb-orbita-css", r, StringComparison.Ordinal);
        Assert.Equal(r, Inyeccion.AnadirAIndex(r, conTema: false));
        Assert.Contains("tema.css", Inyeccion.AnadirAIndex(r), StringComparison.Ordinal);
    }

    [Fact]
    public void Index_EstiloCritico_ConLogoEnLinea_AntesDeLasHojas()
    {
        // Con el servidor caído (arrancando) no se puede pedir nada a ../CloudbitOrbita/:
        // lo que va en el propio html es lo único que llega a la página de «Servidor no disponible».
        var r = Inyeccion.AnadirAIndex(Html, logoDatos: "data:image/webp;base64,QUJD");
        var critico = r.IndexOf("<style id=\"cb-orbita-critico\">", StringComparison.Ordinal);
        Assert.True(critico >= 0);
        Assert.True(critico < r.IndexOf("tema.css", StringComparison.Ordinal));
        Assert.Contains("img[src*=\"icon-transparent\"]", r, StringComparison.Ordinal);
        Assert.Contains("url(\"data:image/webp;base64,QUJD\")", r, StringComparison.Ordinal);
        Assert.Contains("#connectionErrorPage", r, StringComparison.Ordinal);
        Assert.Equal(1, r.Split("cb-orbita-critico").Length - 1);
        Assert.Equal(r, Inyeccion.AnadirAIndex(r, logoDatos: "data:image/webp;base64,QUJD"));
    }

    [Fact]
    public void Index_EstiloCritico_SinTema_SoloLogo()
    {
        var r = Inyeccion.AnadirAIndex(Html, conTema: false, logoDatos: "data:image/webp;base64,QUJD");
        Assert.Contains("icon-transparent", r, StringComparison.Ordinal);
        Assert.DoesNotContain("#connectionErrorPage", r, StringComparison.Ordinal);
    }

    [Fact]
    public void Index_SinLogo_SinEstiloCritico() =>
        Assert.DoesNotContain("cb-orbita-critico", Inyeccion.AnadirAIndex(Html), StringComparison.Ordinal);

    [Theory]
    [InlineData("data:x\"){}body{color:red")]
    [InlineData("javascript:alert(1)")]
    public void EstiloCritico_LogoRaro_NoSeEscribe(string datos) =>
        Assert.Equal(string.Empty, Inyeccion.EstiloCritico(datos, conTema: true));

    [Fact]
    public void Etiqueta_SinDefer_ConVersion()
    {
        Assert.Equal("<script src=\"../CloudbitOrbita/orbita.js?v=0.1.0.0\"></script>", Inyeccion.EtiquetaScript(new Version(0, 1, 0, 0)));
        Assert.Equal("<script src=\"../CloudbitOrbita/orbita.js\"></script>", Inyeccion.EtiquetaScript(null));
    }

    [Fact]
    public void Config_AnadeUnaVez()
    {
        var j = "{\"themes\":[],\"plugins\":[\"htmlVideoPlayer/plugin\",\"WebGPUPlayer\"]}";
        var primera = Inyeccion.AnadirAConfig(j)!;
        Assert.Null(Inyeccion.AnadirAConfig(primera));
        var r = primera;
        var p = JsonDocument.Parse(r).RootElement.GetProperty("plugins").EnumerateArray().Select(e => e.GetString()).ToArray();
        Assert.Equal(new[] { "htmlVideoPlayer/plugin", "WebGPUPlayer", "CloudbitOrbita" }, p);
        Assert.True(JsonDocument.Parse(r).RootElement.TryGetProperty("themes", out _));
    }

    [Theory]
    [InlineData("no es json")]
    [InlineData("[1]")]
    [InlineData("{\"plugins\":3}")]
    [InlineData("")]
    public void Config_Invalido_Null(string j) => Assert.Null(Inyeccion.AnadirAConfig(j));

    [Theory]
    [InlineData("/web", "")]
    [InlineData("/WEB/index.html", "")]
    [InlineData("/jellyfin/web/", "/jellyfin")]
    public void EsIndex_ConBaseUrl(string ruta, string b) => Assert.True(Inyeccion.EsIndex(ruta, b));

    [Theory]
    [InlineData("/web/main.js", "")]
    [InlineData("/web/index.html", "/jellyfin")]
    [InlineData(null, "")]
    public void EsIndex_No(string? ruta, string b) => Assert.False(Inyeccion.EsIndex(ruta, b));

    [Theory]
    [InlineData("/web/config.json", "")]
    [InlineData("/jellyfin/web/config.json", "jellyfin")]
    public void EsConfig_ConBaseUrl(string ruta, string b) => Assert.True(Inyeccion.EsConfig(ruta, b));
}
