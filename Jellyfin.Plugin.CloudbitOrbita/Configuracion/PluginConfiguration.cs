using System;
using System.Linq;
using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.CloudbitOrbita.Configuracion;

/// <summary>
/// Ajustes del carrusel que la web recibe ya acotados.
/// </summary>
/// <param name="Activado">Si el carrusel está encendido.</param>
/// <param name="Titulos">Número de títulos (3-10).</param>
/// <param name="Segundos">Segundos por título (4-20).</param>
/// <param name="IncluirAMedias">Si entra lo que cada usuario tiene a medias (películas y capítulos; como mucho 2).</param>
/// <param name="BibliotecasExcluidas">Ids de bibliotecas fuera, sin vacíos ni repetidos.</param>
public record AjustesPublicos(bool Activado, int Titulos, int Segundos, bool IncluirAMedias, string[] BibliotecasExcluidas);

/// <summary>
/// Configuración del plugin.
/// </summary>
public class PluginConfiguration : BasePluginConfiguration
{
    /// <summary>Gets or sets a value indicating whether the carousel is enabled.</summary>
    public bool Activado { get; set; } = true;

    /// <summary>Gets or sets the number of titles.</summary>
    public int Titulos { get; set; } = 6;

    /// <summary>Gets or sets the seconds per title.</summary>
    public int Segundos { get; set; } = 7;

    /// <summary>Gets or sets a value indicating whether each user's in-progress titles (films and episodes, at most 2) are included.</summary>
    public bool IncluirAMedias { get; set; } = true;

    /// <summary>
    /// Gets or sets a value indicating whether the Órbita theme is written into the web page
    /// (before the first paint; with it, the theme no longer needs to go in Branding).
    /// </summary>
    public bool TemaOrbita { get; set; } = true;

    /// <summary>Gets or sets the excluded library ids.</summary>
    public string[] BibliotecasExcluidas { get; set; } = Array.Empty<string>();

    /// <summary>
    /// Devuelve los valores acotados y las bibliotecas limpias.
    /// </summary>
    /// <returns>Los ajustes públicos.</returns>
    public AjustesPublicos Normalizados() => new(
        Activado,
        Math.Clamp(Titulos, 3, 10),
        Math.Clamp(Segundos, 4, 20),
        IncluirAMedias,
        (BibliotecasExcluidas ?? Array.Empty<string>())
            .Where(b => !string.IsNullOrWhiteSpace(b))
            .Select(b => b.Trim())
            .Distinct(StringComparer.Ordinal)
            .ToArray());
}
