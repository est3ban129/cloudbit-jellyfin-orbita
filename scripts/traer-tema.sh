#!/usr/bin/env bash
# Copia el tema Órbita (repo cloudbit-jellyfin-theme) dentro del plugin, en
# Jellyfin.Plugin.CloudbitOrbita/Web/tema.css. El plugin lo escribe en index.html
# antes del primer pintado: así no se ve un instante el azul de Jellyfin, que es
# lo que pasa cuando el tema llega por «Marca» (se carga con la web ya arrancada).
# Uso: scripts/traer-tema.sh [carpeta del repo del tema]   (por defecto ../cloudbit-jellyfin-theme)
set -euo pipefail
cd "$(dirname "$0")/.."
TEMA="${1:-../cloudbit-jellyfin-theme}"
[ -f "$TEMA/orbita.css" ] || { echo "No encuentro $TEMA/orbita.css" >&2; exit 1; }
if [ -n "$(git -C "$TEMA" status --porcelain -- orbita.css img)" ]; then
    echo "El tema tiene cambios sin commit en orbita.css o img/: haz commit antes." >&2; exit 1
fi
COMMIT=$(git -C "$TEMA" rev-parse HEAD)
DEST=Jellyfin.Plugin.CloudbitOrbita/Web/tema.css
{
    printf '/* Tema Órbita, copiado de est3ban129/cloudbit-jellyfin-theme@%s.\n   No se edita aquí: se cambia en ese repo y se trae con scripts/traer-tema.sh. */\n' "$COMMIT"
    # Las imágenes del tema las sirve el plugin a su lado (CloudbitOrbita/<fichero>).
    # Y las fuentes: Inter va dentro del plugin (licencia OFL en licencias/).
    sed -e 's#url("img/logo-cb\.png")#url("logo.png")#g' \
        -e 's#url("https://cdn\.jsdelivr\.net/npm/@fontsource-variable/inter@5\.3\.0/files/inter-latin-wght-normal\.woff2")#url("inter-latin.woff2")#g' \
        -e 's#url("https://cdn\.jsdelivr\.net/npm/@fontsource-variable/inter@5\.3\.0/files/inter-latin-ext-wght-normal\.woff2")#url("inter-latin-ext.woff2")#g' \
        "$TEMA/orbita.css"
} > "$DEST"
if grep -Eq 'url\("(img/|https?:)' "$DEST"; then
    echo "El tema usa una imagen o una fuente que el plugin no sirve (img/ o una URL externa): añádela." >&2; exit 1
fi
echo "Tema @$COMMIT → $DEST"
