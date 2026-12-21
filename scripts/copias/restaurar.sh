#!/usr/bin/env bash
# Restaura una copia en una base de datos VACÍA. Si ya tiene tablas, no toca nada.
#
#   DATABASE_URL=postgresql://…destino… COPIA_CLAVE=… scripts/copias/restaurar.sh copia.dump.gpg
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/comun.sh"
exigir DATABASE_URL COPIA_CLAVE
export DATABASE_URL

copia="${1:?Falta el archivo de la copia}"
version="$(version_servidor)"
tablas="$(recuentos "$version" | wc -l | tr -d ' ')"
if [[ "$tablas" != 0 ]]; then
  echo "La base de datos de destino ya tiene $tablas tablas: restaura en una vacía." >&2
  exit 1
fi

# Todo o nada: si algo falla a mitad, la base de datos queda como estaba.
gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt "$copia" 3<<<"$COPIA_CLAVE" |
  pg "$version" 'pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname "$DATABASE_URL"'
echo "Restaurada. Filas por tabla:"
recuentos "$version"
