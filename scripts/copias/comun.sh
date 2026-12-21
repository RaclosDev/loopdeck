# Funciones compartidas por los scripts de esta carpeta. Se carga con «source», no se ejecuta.

# Las herramientas de PostgreSQL van en un contenedor: solo hacen falta Docker y gpg (viene con Git
# para Windows). La contraseña pasa por variables de entorno, nunca por la línea de órdenes.
pg() {
  local version="$1"
  shift
  docker run --rm -i ${RED_DOCKER:+--network "$RED_DOCKER"} -e DATABASE_URL "postgres:$version-alpine" \
    sh -c "$*"
}

exigir() {
  local nombre
  for nombre in "$@"; do
    if [[ -z "${!nombre:-}" ]]; then
      echo "Falta la variable $nombre (docs/operacion.md)" >&2
      exit 1
    fi
  done
}

version_servidor() {
  # psql de cualquier versión puede preguntarla; pg_dump, en cambio, no puede ser anterior al servidor.
  pg 17 'psql "$DATABASE_URL" -XtAc "SHOW server_version_num"' | tr -d '[:space:]' | sed -E 's/[0-9]{4}$//'
}

# Una línea «tabla número de filas» por tabla.
recuentos() {
  pg "$1" 'psql "$DATABASE_URL" -XtA -F " "' <<'SQL'
SELECT c.relname, (xpath('/row/n/text()',
  query_to_xml(format('SELECT count(*) AS n FROM public.%I', c.relname), false, true, '')))[1]
FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace ORDER BY 1;
SQL
}
