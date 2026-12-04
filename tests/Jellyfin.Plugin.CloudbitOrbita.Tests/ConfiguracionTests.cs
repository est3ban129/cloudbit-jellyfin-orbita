using Jellyfin.Plugin.CloudbitOrbita;
using Jellyfin.Plugin.CloudbitOrbita.Configuracion;
using Xunit;

namespace Jellyfin.Plugin.CloudbitOrbita.Tests;

public class ConfiguracionTests
{
    [Fact]
    public void Defaults()
    {
        var a = new PluginConfiguration().Normalizados();
        Assert.True(a.Activado);
        Assert.Equal(6, a.Titulos);
        Assert.Equal(7, a.Segundos);
        Assert.True(a.IncluirAMedias);
        Assert.Empty(a.BibliotecasExcluidas);
    }

    [Theory, InlineData(1, 3), InlineData(50, 10), InlineData(8, 8)]
    public void Titulos_Acotados(int dado, int esperado) =>
        Assert.Equal(esperado, new PluginConfiguration { Titulos = dado }.Normalizados().Titulos);

    [Theory, InlineData(0, 4), InlineData(99, 20)]
    public void Segundos_Acotados(int dado, int esperado) =>
        Assert.Equal(esperado, new PluginConfiguration { Segundos = dado }.Normalizados().Segundos);

    [Fact]
    public void Bibliotecas_SinVaciosNiRepetidos() =>
        Assert.Equal(
            new[] { "a" },
            new PluginConfiguration { BibliotecasExcluidas = new[] { "a", "", "a", " " } }.Normalizados().BibliotecasExcluidas);

    [Fact]
    public void Version_DelEnsamblado_EsCuatroNumeros() =>
        Assert.Equal(4, typeof(Plugin).Assembly.GetName().Version!.ToString().Split('.').Length);

    [Fact]
    public void TemaOrbita_EncendidoPorDefecto() => Assert.True(new PluginConfiguration().TemaOrbita);
}
