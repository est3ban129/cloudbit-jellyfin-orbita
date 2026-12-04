#!/usr/bin/env bash
# Uso: scripts/empaquetar.sh <versión> "<cambios>"
# Construye el plugin, lo comprime y añade la versión a manifest.json.
# Con PUBLICAR=1 además crea la release en GitHub, hace commit del manifiesto y lo sube.
#
# Fallos a medias con PUBLICAR=1 (el manifiesto se toca antes de publicar):
#  - Si `gh release create` falla, el script restaura manifest.json
#    (git checkout -- manifest.json) y sale con error: no queda nada publicado
#    ni cambiado, se puede repetir.
#  - Si la release SÍ se creó pero el commit falla, el script imprime los comandos
#    exactos para terminar a mano (git add manifest.json && git commit && git push
#    origin main); si el commit se hizo y solo falla el push, imprime solo
#    `git push origin main`. En ambos casos sale con error. NO repitas el script:
#    la release ya existe.
# Con PUBLICAR=1 hay que estar en main, con origin apuntando a github.com/$REPO, y
# HEAD ya subido (== origin/main): la release se crea con --target apuntando a ese commit.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ $# -ne 2 ]; then
    echo "Uso: $0 <versión> \"<cambios>\"" >&2
    exit 2
fi
VERSION="$1"
CAMBIOS="$2"
REPO="est3ban129/cloudbit-jellyfin-orbita"
ZIP="artifacts/cloudbit-orbita_${VERSION}.zip"
PUBLICAR="${PUBLICAR:-0}"

# 1. La versión pedida debe ser la del ensamblado.
DECLARADA=$(sed -n 's:.*<Version>\(.*\)</Version>.*:\1:p' Directory.Build.props | head -n1)
if [ "$VERSION" != "$DECLARADA" ]; then
    echo "La versión $VERSION no coincide con Directory.Build.props ($DECLARADA)." >&2
    exit 1
fi

# 2. Árbol limpio.
if [ -n "$(git status --porcelain)" ]; then
    echo "El árbol de trabajo no está limpio: haz commit antes de empaquetar." >&2
    git status --short >&2
    exit 1
fi

# 2b. Las releases salen de un main ya subido.
RAMA=$(git rev-parse --abbrev-ref HEAD)
if [ "$PUBLICAR" = "1" ]; then
    [ "$RAMA" = "main" ] || { echo "PUBLICAR=1 exige la rama main (estás en $RAMA)." >&2; exit 1; }
    ORIGEN=$(git remote get-url origin 2>/dev/null) || { echo "PUBLICAR=1 exige un remoto origin." >&2; exit 1; }
    if ! printf '%s\n' "$ORIGEN" | grep -Eq "github\.com[:/]${REPO}(\.git)?/?\$"; then
        echo "origin ($ORIGEN) no es github.com/$REPO: no publico." >&2
        exit 1
    fi
    git fetch origin main
    if [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then
        echo "HEAD no coincide con origin/main: sube el commit (git push origin main) antes de publicar." >&2
        exit 1
    fi
elif [ "$RAMA" != "main" ]; then
    echo "Aviso: estás en $RAMA, no en main (no pasa nada sin PUBLICAR=1)." >&2
fi
COMMIT=$(git rev-parse HEAD)

# 3. Que el manifiesto no tenga ya esta versión (antes de gastar tiempo en compilar).
python3 - "$VERSION" <<'PY'
import json, sys
m = json.load(open("manifest.json", encoding="utf-8"))
if any(v["version"] == sys.argv[1] for p in m for v in p["versions"]):
    sys.exit(f"La versión {sys.argv[1]} ya está en manifest.json.")
PY

# 4. Pruebas.
scripts/dotnet.sh test
node --test tests/js/*.test.js

# 5. Compilar y comprimir solo el DLL.
rm -rf artifacts/publish
mkdir -p artifacts
scripts/dotnet.sh publish Jellyfin.Plugin.CloudbitOrbita -c Release -o artifacts/publish
DLL="artifacts/publish/Jellyfin.Plugin.CloudbitOrbita.dll"
[ -f "$DLL" ] || { echo "No se generó $DLL" >&2; exit 1; }
rm -f "$ZIP"
(cd artifacts/publish && zip -j -X -q "../../$ZIP" Jellyfin.Plugin.CloudbitOrbita.dll)

# 6. MD5 (macOS: md5 -q; Linux: md5sum).
if command -v md5 >/dev/null 2>&1; then
    MD5=$(md5 -q "$ZIP")
else
    MD5=$(md5sum "$ZIP" | cut -d' ' -f1)
fi
MD5=$(printf '%s' "$MD5" | tr 'A-F' 'a-f')

# 7. Manifiesto.
python3 - "$VERSION" "$CAMBIOS" "$MD5" "$REPO" <<'PY'
import datetime, json, sys
version, cambios, md5, repo = sys.argv[1:5]
ruta = "manifest.json"
m = json.load(open(ruta, encoding="utf-8"))
paquete = next(p for p in m if p["guid"] == "13c571d2-d114-4374-8082-981892b52a92")
if any(v["version"] == version for v in paquete["versions"]):
    sys.exit(f"La versión {version} ya está en manifest.json.")
paquete["versions"].insert(0, {
    "version": version,
    "changelog": cambios,
    "targetAbi": "12.0.0.0",
    "sourceUrl": f"https://github.com/{repo}/releases/download/v{version}/cloudbit-orbita_{version}.zip",
    "checksum": md5,
    "timestamp": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
})
with open(ruta, "w", encoding="utf-8") as f:
    json.dump(m, f, indent=4, ensure_ascii=False)
    f.write("\n")
PY

echo "Zip:      $ZIP"
echo "MD5:      $MD5"
echo "Manifest: manifest.json actualizado con $VERSION"

echo "Aviso: el MD5 cambia en cada compilación; sube a la release ESTE zip (el de esta ejecución)."

# 8. Publicación: solo con PUBLICAR=1.
if [ "$PUBLICAR" = "1" ]; then
    if ! gh release create "v${VERSION}" "$ZIP" --repo "$REPO" --target "$COMMIT" --title "v${VERSION}" --notes "$CAMBIOS"; then
        git checkout -- manifest.json
        echo "Falló gh release create: manifest.json restaurado, nada publicado." >&2
        exit 1
    fi
    if ! { git add manifest.json && git commit -m "release: v${VERSION}"; }; then
        echo "La release v${VERSION} YA está creada pero falló el commit. Termina a mano:" >&2
        echo "  git add manifest.json && git commit -m \"release: v${VERSION}\" && git push origin main" >&2
        exit 1
    fi
    if ! git push origin main; then
        echo "La release v${VERSION} YA está creada y el commit hecho, pero falló el push. Termina a mano:" >&2
        echo "  git push origin main" >&2
        exit 1
    fi
else
    echo "Sin PUBLICAR=1 me paro aquí. Con PUBLICAR=1 haría:"
    echo "  gh release create v${VERSION} $ZIP --repo $REPO --target $COMMIT --title v${VERSION} --notes \"$CAMBIOS\""
    echo "  git add manifest.json && git commit -m \"release: v${VERSION}\" && git push origin main"
fi
