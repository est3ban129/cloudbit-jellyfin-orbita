using System;
using System.Linq;
using System.Reflection;
using System.Text.Json;
using Jellyfin.Plugin.CloudbitOrbita.Api;
using Jellyfin.Plugin.CloudbitOrbita.Configuracion;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace Jellyfin.Plugin.CloudbitOrbita.Tests;

public class ControllerTests
{
    private const string CacheLarga = "public, max-age=31536000, immutable";

    private static OrbitaController Controlador() => new()
    {
        ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() },
    };

    private static MethodInfo Accion(string nombre) =>
        typeof(OrbitaController).GetMethod(nombre) ?? throw new InvalidOperationException(nombre);

    [Fact]
    public void Ruta_EsCloudbitOrbita()
    {
        var r = typeof(OrbitaController).GetCustomAttribute<RouteAttribute>();
        Assert.Equal("CloudbitOrbita", r!.Template);
        Assert.NotNull(typeof(OrbitaController).GetCustomAttribute<ApiControllerAttribute>());
    }

    [Fact]
    public void Ajustes_RequiereSesion()
    {
        var m = Accion(nameof(OrbitaController.Ajustes));
        Assert.NotNull(m.GetCustomAttribute<AuthorizeAttribute>());
        Assert.Null(m.GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.Null(typeof(OrbitaController).GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.Equal("ajustes", m.GetCustomAttribute<HttpGetAttribute>()!.Template);
    }

    [Fact]
    public void JsYCss_SonAnonimos()
    {
        Assert.NotNull(Accion(nameof(OrbitaController.Js)).GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.NotNull(Accion(nameof(OrbitaController.Css)).GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.Equal("orbita.js", Accion(nameof(OrbitaController.Js)).GetCustomAttribute<HttpGetAttribute>()!.Template);
        Assert.Equal("orbita.css", Accion(nameof(OrbitaController.Css)).GetCustomAttribute<HttpGetAttribute>()!.Template);
    }

    [Fact]
    public void OrbitaJs_ConcatenaEnOrden()
    {
        var js = PaqueteWeb.ConstruirJs(typeof(Plugin).Assembly);
        var marcas = PaqueteWeb.OrdenJs.Select(f => js.IndexOf("/* " + f + " */", StringComparison.Ordinal)).ToArray();
        Assert.Equal(new[] { "ventana.js", "seleccion.js", "datos.js", "carrusel.js", "efectos.js", "arranque.js" }, PaqueteWeb.OrdenJs);
        Assert.All(marcas, i => Assert.True(i >= 0));
        Assert.True(marcas.SequenceEqual(marcas.OrderBy(i => i)), "orden: " + string.Join(",", marcas));

        // El contenido real de cada fichero está, y en el mismo orden.
        // El plugin de ventana va el primero: existe aunque lo de después no se entienda.
        var trozos = new[]
        {
            "window.CloudbitOrbita = function",
            "window.CloudbitOrbitaLib.seleccion = api",
            "window.CloudbitOrbitaLib.datos = lib",
            "window.CloudbitOrbitaLib.carrusel",
            "lib.efectos = {",
            "window.CloudbitOrbitaLib.arranque =",
        };
        var pos = trozos.Select(t => js.IndexOf(t, StringComparison.Ordinal)).ToArray();
        Assert.All(pos, i => Assert.True(i >= 0));
        Assert.True(pos.SequenceEqual(pos.OrderBy(i => i)));
        Assert.Contains("\n;\n", js, StringComparison.Ordinal);
        Assert.StartsWith("/* ventana.js */", js, StringComparison.Ordinal);

        // La sintaxis ES2017 del plugin de ventana viejo ya no está en el paquete.
        Assert.DoesNotContain("async () => class", js, StringComparison.Ordinal);
    }

    [Fact]
    public void OrbitaJs_CacheLarga()
    {
        var c = Controlador();
        var r = Assert.IsType<ContentResult>(c.Js());
        Assert.Equal("application/javascript; charset=utf-8", r.ContentType);
        Assert.Equal(CacheLarga, c.Response.Headers.CacheControl.ToString());
        Assert.Contains("window.CloudbitOrbita =", r.Content, StringComparison.Ordinal);
    }

    [Fact]
    public void OrbitaCss_CacheLarga()
    {
        var c = Controlador();
        var r = Assert.IsType<ContentResult>(c.Css());
        Assert.Equal("text/css; charset=utf-8", r.ContentType);
        Assert.Equal(CacheLarga, c.Response.Headers.CacheControl.ToString());
        Assert.Contains(".cb-orbita", r.Content, StringComparison.Ordinal);
    }

    [Fact]
    public void Ajustes_NombresTalCual()
    {
        var r = Assert.IsType<JsonResult>(Controlador().Ajustes());
        var opciones = Assert.IsType<JsonSerializerOptions>(r.SerializerSettings);
        Assert.Null(opciones.PropertyNamingPolicy);
        var json = JsonSerializer.Serialize(r.Value, opciones);
        foreach (var n in new[] { "Activado", "Titulos", "Segundos", "IncluirAMedias", "BibliotecasExcluidas" })
        {
            Assert.Contains("\"" + n + "\"", json, StringComparison.Ordinal);
        }

        Assert.IsType<AjustesPublicos>(r.Value);
    }

    [Fact]
    public void Recursos_SoloJsYCss_SinCs()
    {
        var nombres = typeof(Plugin).Assembly.GetManifestResourceNames();
        foreach (var f in PaqueteWeb.OrdenJs.Append("orbita.css"))
        {
            Assert.Contains(PaqueteWeb.Prefijo + f, nombres);
        }

        Assert.DoesNotContain(nombres, n => n.EndsWith(".cs", StringComparison.Ordinal));
    }

    [Fact]
    public void LogoMini_EsDataUriWebpPequeno()
    {
        var d = PaqueteWeb.LogoMiniDatos(typeof(PaqueteWeb).Assembly);
        Assert.StartsWith("data:image/webp;base64,", d, StringComparison.Ordinal);
        // Va en cada index.html: que no crezca sin darse cuenta.
        Assert.InRange(d.Length, 100, 12000);
        Assert.Same(d, PaqueteWeb.LogoMiniDatos(typeof(PaqueteWeb).Assembly));
    }

    [Fact]
    public void Logo_EsPngAnonimoConCacheDeUnaSemana()
    {
        var m = Accion(nameof(OrbitaController.Logo));
        Assert.NotNull(m.GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.Equal("logo.png", m.GetCustomAttribute<HttpGetAttribute>()!.Template);

        var c = Controlador();
        var r = Assert.IsType<FileContentResult>(c.Logo());
        Assert.Equal("image/png", r.ContentType);
        Assert.Equal(new byte[] { 0x89, 0x50, 0x4E, 0x47 }, r.FileContents.Take(4).ToArray());
        Assert.Equal("public, max-age=604800", c.Response.Headers.CacheControl.ToString());
    }

    [Fact]
    public void Css_PoneElLogoEnElSplash()
    {
        var css = PaqueteWeb.ConstruirCss(typeof(Plugin).Assembly);
        Assert.Contains("#reactRoot > .splashLogo", css, StringComparison.Ordinal);
        Assert.Contains("url(\"logo.png\")", css, StringComparison.Ordinal);
        Assert.Contains("html body header.MuiAppBar-root .MuiStack-root > a.MuiButton-sizeLarge .MuiButton-startIcon img", css, StringComparison.Ordinal);
    }

    [Fact]
    public void Tema_AnonimoConCacheLargaYSinImagenesSueltas()
    {
        var m = Accion(nameof(OrbitaController.Tema));
        Assert.NotNull(m.GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.Equal("tema.css", m.GetCustomAttribute<HttpGetAttribute>()!.Template);
        var c = Controlador();
        var r = Assert.IsType<ContentResult>(c.Tema());
        Assert.Equal(CacheLarga, c.Response.Headers.CacheControl.ToString());
        Assert.StartsWith("/* Tema Órbita, copiado de est3ban129/cloudbit-jellyfin-theme@", r.Content, StringComparison.Ordinal);
        Assert.Contains("--orb-brand", r.Content, StringComparison.Ordinal);
        // Toda imagen del tema la sirve el plugin a su lado.
        Assert.DoesNotContain("url(\"img/", r.Content, StringComparison.Ordinal);
        Assert.DoesNotContain("url(\"http", r.Content, StringComparison.Ordinal);
        foreach (var f in PaqueteWeb.Fuentes)
        {
            Assert.Contains("url(\"" + f + "\")", r.Content, StringComparison.Ordinal);
        }
    }

    [Fact]
    public void Fuente_SoloLasDelTema()
    {
        Assert.NotNull(Accion(nameof(OrbitaController.Fuente)).GetCustomAttribute<AllowAnonymousAttribute>());
        var c = Controlador();
        var r = Assert.IsType<FileContentResult>(c.Fuente("inter-latin"));
        Assert.Equal("font/woff2", r.ContentType);
        Assert.Equal("wOF2"u8.ToArray(), r.FileContents.Take(4).ToArray());
        Assert.IsType<NotFoundResult>(Controlador().Fuente("../Plugin"));
        Assert.IsType<NotFoundResult>(Controlador().Fuente("otra"));
    }
}
