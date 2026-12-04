using System;
using System.Collections.Generic;
using System.Globalization;
using Jellyfin.Plugin.CloudbitOrbita.Configuracion;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.CloudbitOrbita;

/// <summary>
/// Plugin Cloudbit Orbita: carrusel de portada para jellyfin-web.
/// </summary>
public class Plugin : BasePlugin<PluginConfiguration>, IHasWebPages
{
    /// <summary>
    /// Initializes a new instance of the <see cref="Plugin"/> class.
    /// </summary>
    /// <param name="applicationPaths">Rutas de la aplicación.</param>
    /// <param name="xmlSerializer">Serializador XML.</param>
    public Plugin(IApplicationPaths applicationPaths, IXmlSerializer xmlSerializer)
        : base(applicationPaths, xmlSerializer)
    {
        Instance = this;
    }

    /// <summary>
    /// Gets the current plugin instance.
    /// </summary>
    public static Plugin? Instance { get; private set; }

    /// <inheritdoc />
    public override string Name => "Cloudbit Orbita";

    /// <inheritdoc />
    public override Guid Id => Guid.Parse("13c571d2-d114-4374-8082-981892b52a92");

    /// <inheritdoc />
    public override string Description => "Carrusel de portada para Jellyfin.";

    /// <inheritdoc />
    public override string ConfigurationFileName => "Jellyfin.Plugin.CloudbitOrbita.xml";

    /// <inheritdoc />
    public IEnumerable<PluginPageInfo> GetPages()
    {
        return new[]
        {
            new PluginPageInfo
            {
                Name = Name,
                EnableInMainMenu = true,
                DisplayName = "Cloudbit Orbita",
                MenuIcon = "view_carousel",
                EmbeddedResourcePath = string.Format(CultureInfo.InvariantCulture, "{0}.Configuracion.configPage.html", GetType().Namespace),
            },
        };
    }
}
