#!/usr/bin/env bash
# Uso: scripts/empaquetar.sh <versión> "<cambios>"
# Construye el plugin, lo comprime y añade la versión a manifest.json.
# Con PUBLICAR=1 además crea la release en GitHub, hace commit del manifiesto y lo sube.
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

# 8. Publicación: solo con PUBLICAR=1.
if [ "$PUBLICAR" = "1" ]; then
    gh release create "v${VERSION}" "$ZIP" --title "v${VERSION}" --notes "$CAMBIOS"
    git add manifest.json
    git commit -m "release: v${VERSION}"
    git push
else
    echo "Sin PUBLICAR=1 me paro aquí. Con PUBLICAR=1 haría:"
    echo "  gh release create v${VERSION} $ZIP --title v${VERSION} --notes \"$CAMBIOS\""
    echo "  git add manifest.json && git commit -m \"release: v${VERSION}\" && git push"
fi
