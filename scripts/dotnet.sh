#!/usr/bin/env bash
# No hay SDK de .NET en este Mac: todo dotnet va por Docker.
set -euo pipefail
cd "$(dirname "$0")/.."
exec docker run --rm -v "$PWD":/src -w /src -v cb-nuget:/root/.nuget mcr.microsoft.com/dotnet/sdk:10.0 dotnet "$@"
