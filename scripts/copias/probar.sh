#!/usr/bin/env bash
# Comprueba que una copia sirve: la restaura en un PostgreSQL desechable, enseña sus filas y lo borra.
#
#   COPIA_CLAVE=… scripts/copias/probar.sh loopdeck-…-pg17.dump.gpg
#
# Con DATABASE_URL, además compara los recuentos con esa base de datos (solo la lee). Si está en uso,
# puede haber diferencias por lo que se haya escrito después de la copia.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/comun.sh"
exigir COPIA_CLAVE
copia="${1:?Falta el archivo de la copia}"
version="$(sed -nE 's/.*-pg([0-9]+)\.dump\.gpg$/\1/p' <<<"$copia")"
version="${version:-17}"
origen="${DATABASE_URL:-}"
esperado=""
if [[ -n "$origen" ]]; then
  export DATABASE_URL
  esperado="$(recuentos "$version")"
fi

nombre="loopdeck-copia-$RANDOM$RANDOM"
limpiar() {
  docker rm -f -v "$nombre" >/dev/null 2>&1 || true
  docker network rm "$nombre" >/dev/null 2>&1 || true
}
trap limpiar EXIT
docker network create "$nombre" >/dev/null
docker run -d --name "$nombre" --network "$nombre" -e POSTGRES_PASSWORD=desechable \
  "postgres:$version-alpine" >/dev/null
until docker exec "$nombre" pg_isready -q -h 127.0.0.1 -U postgres; do sleep 1; done

export RED_DOCKER="$nombre" DATABASE_URL="postgresql://postgres:desechable@$nombre:5432/postgres"
bash "$(dirname "${BASH_SOURCE[0]}")/restaurar.sh" "$copia"
if [[ -n "$origen" ]]; then
  if ! diff <(echo "$esperado") <(recuentos "$version"); then
    echo "Los recuentos no coinciden (< origen, > copia)." >&2
    exit 1
  fi
  echo "Los recuentos coinciden con los del origen."
fi
