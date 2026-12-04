using System;
using System.Text.Json;
using Jellyfin.Plugin.CloudbitOrbita.Configuracion;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.CloudbitOrbita.Api;

/// <summary>
/// Sirve el carrusel al navegador: el JS, el CSS y el logo del splash (anónimos: index.html los carga antes
/// de iniciar sesión y no llevan nada privado) y los ajustes (con sesión).
/// </summary>
[ApiController]
[Route("CloudbitOrbita")]
public class OrbitaController : ControllerBase
{
    /// <summary>Caché del JS y el CSS: la URL lleva la versión (?v=), así que no caducan nunca.</summary>
    public const string CacheLarga = "public, max-age=31536000, immutable";

    private static readonly Lazy<string> JsPaquete = new(() => PaqueteWeb.ConstruirJs(typeof(OrbitaController).Assembly));
    /// <summary>Caché del logo: su URL no lleva versión, así que caduca a la semana.</summary>
    public const string CacheLogo = "public, max-age=604800";

    private static readonly Lazy<byte[]> LogoPaquete = new(() => PaqueteWeb.LeerLogo(typeof(OrbitaController).Assembly));
    private static readonly Lazy<string> TemaPaquete = new(() => PaqueteWeb.ConstruirTema(typeof(OrbitaController).Assembly));
    private static readonly Lazy<string> CssPaquete = new(() => PaqueteWeb.ConstruirCss(typeof(OrbitaController).Assembly));

    // Los nombres tal cual se declaran (PascalCase): Jellyfin usa camelCase por defecto.
    private static readonly JsonSerializerOptions NombresTalCual = new() { PropertyNamingPolicy = null };

    /// <summary>Gets the carousel script (the JS files in order).</summary>
    /// <returns>El JS.</returns>
    [HttpGet("orbita.js")]
    [AllowAnonymous]
    public IActionResult Js()
    {
        Response.Headers.CacheControl = CacheLarga;
        return Content(JsPaquete.Value, "application/javascript; charset=utf-8");
    }

    /// <summary>Gets the carousel style sheet.</summary>
    /// <returns>El CSS.</returns>
    [HttpGet("orbita.css")]
    [AllowAnonymous]
    public IActionResult Css()
    {
        Response.Headers.CacheControl = CacheLarga;
        return Content(CssPaquete.Value, "text/css; charset=utf-8");
    }

    /// <summary>Gets the Órbita theme style sheet.</summary>
    /// <returns>El CSS del tema.</returns>
    [HttpGet("tema.css")]
    [AllowAnonymous]
    public IActionResult Tema()
    {
        Response.Headers.CacheControl = CacheLarga;
        return Content(TemaPaquete.Value, "text/css; charset=utf-8");
    }

    /// <summary>Gets one of the theme fonts.</summary>
    /// <param name="nombre">Nombre sin extensión (solo los de <see cref="PaqueteWeb.Fuentes"/>).</param>
    /// <returns>El woff2, o 404.</returns>
    [HttpGet("{nombre}.woff2")]
    [AllowAnonymous]
    public IActionResult Fuente([FromRoute] string nombre)
    {
        var fichero = nombre + ".woff2";
        if (Array.IndexOf(PaqueteWeb.Fuentes, fichero) < 0)
        {
            return NotFound();
        }

        // El nombre no cambia entre versiones, así que no es immutable.
        Response.Headers.CacheControl = CacheLogo;
        return File(PaqueteWeb.LeerBytes(typeof(OrbitaController).Assembly, fichero), "font/woff2");
    }

    /// <summary>Gets the logo shown on the loading splash.</summary>
    /// <returns>El PNG.</returns>
    [HttpGet("logo.png")]
    [AllowAnonymous]
    public IActionResult Logo()
    {
        Response.Headers.CacheControl = CacheLogo;
        return File(LogoPaquete.Value, "image/png");
    }

    /// <summary>Gets the public carousel settings, already clamped.</summary>
    /// <returns>Los ajustes en JSON.</returns>
    [HttpGet("ajustes")]
    [Authorize]
    public IActionResult Ajustes()
    {
        var configuracion = Plugin.Instance?.Configuration ?? new PluginConfiguration();
        Response.Headers.CacheControl = "no-store";
        return new JsonResult(configuracion.Normalizados(), NombresTalCual);
    }
}
