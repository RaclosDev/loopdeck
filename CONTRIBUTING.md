# Desarrollo de LoopDeck

Requisitos: Node.js 26, la versión de `frontend/.nvmrc` y de la CI (como mínimo, 22.22.2), Java 21 y Docker en ejecución para PostgreSQL y los tests de integración.

## Configuración

El recorrido siguiente ejecuta PostgreSQL en Docker y la API y el frontend en sus servidores de desarrollo.

1. Desde la raíz, ejecuta `npm ci` para instalar los hooks del repositorio.
2. Copia `.env.example` a `.env` y sustituye los placeholders. `JWT_SECRET` es obligatorio, debe tener al menos 32 bytes y no puede comenzar por `CHANGE_ME`. Puedes generar un valor con `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Usa también una contraseña propia para PostgreSQL.
3. Arranca la base de datos con `docker compose up -d postgres`.
4. Carga las variables en la terminal donde ejecutarás Java; Spring no lee `.env` automáticamente. Usa uno de los bloques siguientes desde la raíz.

**PowerShell:**

```powershell
Get-Content .env | ForEach-Object {
    if ($_ -match '^([A-Z_][A-Z0-9_]*)=(.*)$') {
        [Environment]::SetEnvironmentVariable($matches[1], $matches[2], 'Process')
    }
}
$env:SPRING_DATASOURCE_URL = "jdbc:postgresql://localhost:$($env:POSTGRES_PORT)/$($env:POSTGRES_DB)"
$env:SPRING_DATASOURCE_USERNAME = $env:POSTGRES_USER
$env:SPRING_DATASOURCE_PASSWORD = $env:POSTGRES_PASSWORD
cd backend
.\mvnw.cmd spring-boot:run
```

**Bash:**

```bash
set -a
. ./.env
set +a
export SPRING_DATASOURCE_URL="jdbc:postgresql://localhost:$POSTGRES_PORT/$POSTGRES_DB"
export SPRING_DATASOURCE_USERNAME="$POSTGRES_USER"
export SPRING_DATASOURCE_PASSWORD="$POSTGRES_PASSWORD"
cd backend
./mvnw spring-boot:run
```

Los ejemplos usan el formato `CLAVE=valor` de `.env.example`, sin comillas ni espacios alrededor de `=`. Si eliges valores con caracteres especiales del shell, expórtalos manualmente en lugar de cargar el archivo con Bash.

5. En otra terminal, entra en `frontend`, copia `.env.example` a `.env`, ejecuta `npm ci` y después `npm run dev`. Abre la URL que indique Vite (por defecto, `http://localhost:5173`). El ejemplo de CORS ya permite ese origen.
6. Crea una cuenta desde la app y añade un mazo o importa una plantilla para empezar a estudiar.

Puedes usar el registro con correo y contraseña sin configurar Google ni Gemini. Google requiere un client ID con los orígenes configurados. Gemini es necesario para las funciones de IA; no lo es para crear y repasar tarjetas manualmente.

Para construir la imagen unificada de producción, consulta el [Dockerfile de la raíz](Dockerfile), la [descripción del despliegue](docs/arquitectura.md#construcción-y-entrega) y la [guía de operación](docs/operacion.md). Esta imagen necesita PostgreSQL y sus variables de entorno al ejecutarse.

## Verificación según el cambio

Durante el desarrollo ejecuta los tests de regresión pertinentes. Al terminar, valida una vez el alcance afectado; repite solo las comprobaciones invalidadas por nuevos cambios o fallos.

| Cambio                                                  | Comprobación local final                                                                                                                                                 |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Frontend                                                | En `frontend`: `npm test` y `npm run build` (incluye TypeScript). Para interacción, `npm run e2e -- --grep 'flujo afectado'`. Si borras o mueves código, `npm run knip`. |
| Backend                                                 | En `backend`: `./mvnw clean verify`, que incluye tests, integración y empaquetado. No hace falta un `package` adicional.                                                 |
| Contratos API, autenticación o cambios transversales    | Ambas partes y sus integraciones afectadas.                                                                                                                              |
| Docker, dependencias de producción, sesión o uso sin conexión | `npm run e2e:imagen` desde la raíz: construye la imagen, la levanta con PostgreSQL y 512 MB, la recorre con un navegador y lo borra todo. |
| CI o selector de rutas                                  | `npm run test:workflow`, revisión del workflow y los checks que este cambie.                                                                                             |
| Solo documentación                                      | Revisión del texto, enlaces y `git diff --check`; no builds de aplicación.                                                                                               |

El hook formatea y hace lint **solo de los archivos staged**. Ejecuta `npm run lint` completo en frontend si cambias sus reglas o para investigar un fallo; no lo repitas por rutina antes del hook.

Los tests backend arrancan PostgreSQL con Testcontainers. En Docker Desktop que requiera API 1.44: `.\mvnw.cmd '-DargLine=-Dapi.version=1.44' clean verify`. Para Playwright, instala los navegadores con `npx playwright install chromium webkit`; el proyecto `iphone` usa el motor de Safari.

La CI conserva lint, tests y build completos de cada parte afectada, con umbrales de cobertura (Vitest y JaCoCo) que no deben bajar; ejecuta toda la suite de navegador cuando afecta al frontend. Los cambios de contrato activan ambos lados. Las rutas desconocidas activan todos los checks. Todo lo que va dentro de la imagen activa además `docker-build`, que la construye y la recorre. `ci-ok` falla si alguno falla, se cancela o se omite sin que el selector lo haya decidido. Los cambios exclusivos de documentación no arrancan Java, navegadores ni Docker. El selector tiene tests propios. Un commit nuevo cancela las ejecuciones antiguas de su PR, no las de `main`. La versión de Node sale de `frontend/.nvmrc` y es la misma que en los Dockerfile.

No incluyas secretos, `.env`, artefactos compilados ni cambios ajenos. Usa ramas, PR y Conventional Commits. Un check aplicable fallido bloquea commit y push; no reduzcas tests ni assertions para conseguir verde.

Las migraciones compartidas se conservan: cualquier reparación del esquema o de los datos necesita una migración nueva. Se aplican con la versión anterior atendiendo todavía, así que:

- Empieza cada una con `SET LOCAL lock_timeout = '5s';`. Sin eso, si una consulta larga retiene la tabla, la migración espera y detrás de ella espera toda la aplicación; con el límite falla, sigue en marcha la versión anterior y basta con repetir el despliegue.
- No crees y borres índices en la misma migración: al borrar hace falta un bloqueo que, sumado al de crear, se cruza con los repasos en curso (interbloqueo). Van en dos archivos, o mejor en dos despliegues.
- Al añadir una columna a una tabla que se lee con `SELECT *`, la versión anterior puede responder un error suelto por cada conexión abierta. La app reintenta, pero en consultas nuevas nombra las columnas.

## Participar

- Para un fallo o una idea, abre una [issue](https://github.com/RaclosDev/loopdeck/issues) con su plantilla.
- Para una vulnerabilidad, sigue [SECURITY.md](SECURITY.md) y no abras una issue pública.
- En issues y pull requests rige el [código de conducta](CODE_OF_CONDUCT.md).
