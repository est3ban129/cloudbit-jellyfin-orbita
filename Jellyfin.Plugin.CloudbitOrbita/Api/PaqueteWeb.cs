using System;
using System.IO;
using System.Reflection;
using System.Text;

namespace Jellyfin.Plugin.CloudbitOrbita.Api;

/// <summary>
/// Monta el JS y el CSS que se sirven al navegador a partir de los recursos incrustados
/// (<c>Web/*.js</c>, <c>Web/*.css</c>). Puro: recibe el ensamblado, así se prueba sin servidor.
/// </summary>
public static class PaqueteWeb
{
    /// <summary>Prefijo del nombre de los recursos incrustados.</summary>
    public const string Prefijo = "Jellyfin.Plugin.CloudbitOrbita.Web.";

    /// <summary>Hoja de estilos.</summary>
    public const string Css = "orbita.css";

    /// <summary>Tema Órbita (copia de cloudbit-jellyfin-theme, ver scripts/traer-tema.sh).</summary>
    public const string Tema = "tema.css";

    /// <summary>Logo cb del panel que la hoja pone en el splash de carga.</summary>
    public const string Logo = "logo-cb.png";

    /// <summary>Logo cb pequeño (128 px, WebP) que va escrito dentro de index.html.</summary>
    public const string LogoMini = "logo-cb-mini.webp";

    private static string? _logoMiniDatos;

    /// <summary>
    /// Gets the JS files, in the order they are concatenated (each one needs the previous).
    /// ventana.js (ES5) va el primero: el plugin de ventana existe aunque lo demás falle.
    /// </summary>
    public static string[] OrdenJs { get; } = { "ventana.js", "seleccion.js", "datos.js", "carrusel.js", "efectos.js", "arranque.js" };

    /// <summary>
    /// Concatena los JS en orden, cada uno con su marca y separados por salto de línea y punto y coma.
    /// </summary>
    /// <param name="ensamblado">Ensamblado con los recursos.</param>
    /// <returns>El JS completo.</returns>
    public static string ConstruirJs(Assembly ensamblado)
    {
        var sb = new StringBuilder();
        for (var i = 0; i < OrdenJs.Length; i++)
        {
            if (i > 0)
            {
                sb.Append("\n;\n");
            }

            sb.Append("/* ").Append(OrdenJs[i]).Append(" */\n");
            sb.Append(Leer(ensamblado, OrdenJs[i]));
        }

        return sb.Append('\n').ToString();
    }

    /// <summary>Lee la hoja de estilos.</summary>
    /// <param name="ensamblado">Ensamblado con los recursos.</param>
    /// <returns>El CSS.</returns>
    public static string ConstruirCss(Assembly ensamblado) => Leer(ensamblado, Css);

    /// <summary>Lee el tema.</summary>
    /// <param name="ensamblado">Ensamblado con los recursos.</param>
    /// <returns>El CSS del tema.</returns>
    public static string ConstruirTema(Assembly ensamblado) => Leer(ensamblado, Tema);

    /// <summary>Lee el logo del splash.</summary>
    /// <param name="ensamblado">Ensamblado con los recursos.</param>
    /// <returns>Los bytes del PNG.</returns>
    public static byte[] LeerLogo(Assembly ensamblado) => LeerBytes(ensamblado, Logo);

    /// <summary>
    /// Logo pequeño como data URI, para escribirlo en index.html: así sale también en las
    /// páginas que jellyfin-web pinta con el servidor caído, cuando no se puede pedir nada
    /// al plugin. Se calcula una vez.
    /// </summary>
    /// <param name="ensamblado">Ensamblado con los recursos.</param>
    /// <returns>El data URI.</returns>
    public static string LogoMiniDatos(Assembly ensamblado)
        => _logoMiniDatos ??= "data:image/webp;base64," + Convert.ToBase64String(LeerBytes(ensamblado, LogoMini));

    /// <summary>Fuentes del tema (Inter, licencia OFL en licencias/), servidas por el plugin.</summary>
    public static string[] Fuentes { get; } = { "inter-latin.woff2", "inter-latin-ext.woff2" };

    /// <summary>Lee un fichero binario incrustado.</summary>
    /// <param name="ensamblado">Ensamblado con los recursos.</param>
    /// <param name="fichero">Nombre del fichero en Web/.</param>
    /// <returns>Los bytes.</returns>
    public static byte[] LeerBytes(Assembly ensamblado, string fichero)
    {
        using var s = ensamblado.GetManifestResourceStream(Prefijo + fichero)
            ?? throw new InvalidOperationException("Falta el recurso incrustado " + fichero);
        using var m = new MemoryStream();
        s.CopyTo(m);
        return m.ToArray();
    }

    private static string Leer(Assembly ensamblado, string fichero)
    {
        using var s = ensamblado.GetManifestResourceStream(Prefijo + fichero)
            ?? throw new InvalidOperationException("Falta el recurso incrustado " + fichero);
        using var r = new StreamReader(s, new UTF8Encoding(false));
        return r.ReadToEnd();
    }
}
