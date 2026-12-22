#!/usr/bin/env bash
# Copia cifrada de la base de datos.
#
#   DATABASE_URL=postgresql://… COPIA_CLAVE=… scripts/copias/copiar.sh [carpeta]
#
# Deja loopdeck-<fecha>-pg<versión>.dump.gpg en la carpeta (por defecto, la actual). El volcado se cifra
# al vuelo: nunca toca el disco sin cifrar. Sin COPIA_CLAVE, la copia no se puede abrir: guárdala aparte.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/comun.sh"
exigir DATABASE_URL COPIA_CLAVE
export DATABASE_URL
umask 077

carpeta="${1:-.}"
raiz="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel 2>/dev/null || true)"
mkdir -p "$carpeta"
if [[ -n "$raiz" && "$(git -C "$carpeta" rev-parse --show-toplevel 2>/dev/null || true)" == "$raiz" ]]; then
  echo "La carpeta está dentro del repositorio, que es público: elige otra." >&2
  exit 1
fi

version="$(version_servidor)"
destino="$carpeta/loopdeck-$(date -u +%Y%m%dT%H%M%SZ)-pg$version.dump.gpg"
trap 'rm -f "$destino.parcial"' EXIT
pg "$version" 'pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL"' |
  gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 \
    --symmetric --cipher-algo AES256 --output "$destino.parcial" 3<<<"$COPIA_CLAVE"
# Solo tiene su nombre definitivo si el volcado y el cifrado han terminado bien.
mv "$destino.parcial" "$destino"
echo "$destino ($(du -h "$destino" | cut -f1))"
