using Jellyfin.Plugin.CloudbitOrbita.Web;
using MediaBrowser.Controller;
using MediaBrowser.Controller.Plugins;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;

namespace Jellyfin.Plugin.CloudbitOrbita;

/// <summary>
/// Registro de servicios del plugin.
/// </summary>
public class PluginServiceRegistrator : IPluginServiceRegistrator
{
    /// <inheritdoc />
    public void RegisterServices(IServiceCollection serviceCollection, IServerApplicationHost applicationHost)
    {
        // Reescribe index.html y config.json al servirlos (nada en disco).
        serviceCollection.AddSingleton<IStartupFilter, FiltroInyeccion>();
    }
}
