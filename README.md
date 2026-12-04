# Cloudbit Órbita

Plugin de Jellyfin 12 que añade a la portada un carrusel a pantalla ancha:
«Sigue donde lo dejaste» (lo que tienes a medias, con el tiempo que queda) y
lo recién llegado (títulos nuevos, capítulos nuevos, temporadas nuevas). Cada
título se reproduce con «Continuar» o «Reproducir», o se abre con «Ficha».

![Carrusel en escritorio](docs/capturas/beta-escritorio.jpg)

![Carrusel en móvil](docs/capturas/beta-movil.jpg)

## Instalación

1. En Jellyfin: Panel de control → Plugins → Repositorios → **+**.
2. Pega esta URL (el nombre lo eliges tú):

   ```
   https://raw.githubusercontent.com/est3ban129/cloudbit-jellyfin-orbita/main/manifest.json
   ```

3. Catálogo → **Cloudbit Orbita** → Instalar.
4. Reinicia Jellyfin.

En el catálogo, en el manifiesto y en el panel de plugins se llama «Cloudbit Orbita»,
sin tilde, porque Jellyfin usa ese nombre para su carpeta en disco.

## Ajustes

Panel de control → Plugins → Cloudbit Orbita:

- Carrusel encendido o apagado (por defecto, encendido).
- Número de títulos: de 3 a 10 (por defecto, 6).
- Segundos por título: de 4 a 20 (por defecto, 7).
- Incluir lo que cada usuario tiene a medias (películas y capítulos; como mucho 2).
  Por defecto, sí.
- Bibliotecas excluidas (por defecto, ninguna).
- Aplicar el tema Órbita (por defecto, sí). El plugin lleva una copia del
  [tema Órbita](https://github.com/est3ban129/cloudbit-jellyfin-theme) y la escribe
  en la página antes de pintarla, así que no se ve el azul de Jellyfin mientras
  carga. Con esto encendido, quita el tema de Panel de control → Marca.

Las bibliotecas excluidas no salen en lo recién llegado; lo que cada uno tiene a
medias sale siempre.

## Dónde se ve

Funciona donde se ejecuta la interfaz de jellyfin-web: el navegador, la
aplicación de escritorio y la aplicación de Android en el móvil. Los clientes
que no usan jellyfin-web (por ejemplo Tizen, Android TV, Swiftfin, Infuse,
Findroid o Roku) no lo muestran.

## Qué hace y qué no

- No escribe nada en los ficheros de jellyfin-web: el script se añade al vuelo
  en la respuesta de `index.html`, y su entrada en `config.json` también se
  añade al vuelo. Si algo falla se sirve la respuesta
  original de Jellyfin sin carrusel.
- No llama a ningún servicio externo: todo sale de tu propio servidor, también
  la fuente Inter del tema (licencia SIL OFL 1.1, en `licencias/Inter-OFL.txt`).

## Compilar

No hace falta el SDK de .NET en el equipo: `scripts/dotnet.sh` lo ejecuta en
Docker.

```
scripts/empaquetar.sh 0.1.0.0 "Descripción de los cambios"
```

Comprueba que la versión coincide con `Directory.Build.props` y que el árbol
está limpio, pasa las pruebas, compila, genera `artifacts/cloudbit-orbita_<versión>.zip`
(solo el DLL) y añade la versión a `manifest.json`. Con `PUBLICAR=1` crea además
la release en GitHub y sube el manifiesto.

## Licencia

GPL-3.0, ver [LICENSE](LICENSE). La técnica de inyectar el script al vuelo
sigue la de [StreamLimiter](https://github.com/JellyboxAD/Jellyfin.Plugin.StreamLimit)
(JellyboxAD, GPL-3).
