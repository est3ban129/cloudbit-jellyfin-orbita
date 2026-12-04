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

    /// <summary>Logo cb del panel que la hoja pone en el splash de carga.</summary>
    public const string Logo = "logo-cb.png";

    /// <summary>
    /// Gets the JS files, in the order they are concatenated (each one needs the previous).
    /// ventana.js (ES5) va el primero: el plugin de ventana existe aunque lo demás falle.
    /// </summary>
    public static string[] OrdenJs { get; } = { "ventana.js", "seleccion.js", "datos.js", "carrusel.js", "arranque.js" };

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

    /// <summary>Lee el logo del splash.</summary>
    /// <param name="ensamblado">Ensamblado con los recursos.</param>
    /// <returns>Los bytes del PNG.</returns>
    public static byte[] LeerLogo(Assembly ensamblado)
    {
        using var s = ensamblado.GetManifestResourceStream(Prefijo + Logo)
            ?? throw new InvalidOperationException("Falta el recurso incrustado " + Logo);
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
