# Operación de LoopDeck

[Volver al README](../README.md) · [Arquitectura](arquitectura.md)

Qué hacer para saber si producción está bien, volver atrás, configurar el servidor y recuperar los datos.

## Comprobar la salud

- `GET /api/version` responde `{"version":"<commit>"}` sin sesión ni consultar la base de datos. Sirve como comprobación de salud de la plataforma: en Render, _Settings → Health Check Path_ = `/api/version`. Con ella, Render no envía tráfico a una versión nueva hasta que responde, y la anterior sigue atendiendo.
- La imagen lleva la misma comprobación (`HEALTHCHECK`), que usan Docker y docker-compose.
- El [monitor](../.github/workflows/monitor.yml) la repite cada media hora desde GitHub Actions. Si falla cinco intentos seguidos, GitHub avisa por correo. A mano: `scripts/comprobar-produccion.sh https://loopdeck.raclos.es`.
- El registro del servidor lleva líneas `api_request` (peticiones lentas o con error), `client_error` (errores en el navegador) y `web_vital`. Con `ALERT_EMAIL`, los fallos repetidos llegan además por correo.
- Velocidad real por pantalla, percentil 75 de los últimos 28 días: `SELECT * FROM web_vitals_p75 WHERE metric = 'LCP' ORDER BY device, p75 DESC;`

La salud no incluye la base de datos a propósito: comprobarla cada pocos segundos impediría que Neon se durmiera. Arrancar el servidor sí la despierta: aplica las migraciones pendientes y mira su tamaño. Para verificarla, entra en la app y abre un mazo.

## Volver a la versión anterior

1. En Render, abre el servicio, _Events_ (o _Deploys_), elige el último despliegue bueno y _Rollback_. El despliegue automático queda desactivado hasta que lo vuelvas a activar.
2. Comprueba que `/api/version` responde el commit esperado.
3. Corrige o revierte en `main` con un PR y vuelve a activar el despliegue automático.

**Las migraciones no se deshacen.** Flyway solo avanza: al volver atrás, la versión anterior arranca sobre el esquema nuevo. Flyway lo admite (avisa de que el esquema es más reciente y sigue), y así se probó la versión con 29 migraciones sobre una base con 34. Para que siga siendo posible:

- Cada migración debe funcionar con la versión publicada antes: añade columnas opcionales o tablas, y deja para una versión posterior borrar o renombrar lo que la anterior aún usa.
- Si una migración ya aplicada estropea algo, se arregla con otra migración nueva, no editando la aplicada: Flyway compara su huella y no arrancaría.
- Si se han perdido datos, volver atrás no los recupera: hay que [restaurar](#restaurar).

## Variables de entorno

Las obligatorias no tienen valor por defecto en producción: sin ellas el servidor no arranca.

| Variable | Para qué | Por defecto |
| --- | --- | --- |
| `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` | PostgreSQL. **Obligatorias.** También valen `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` y `PGPASSWORD`. | — |
| `JWT_SECRET` | Firma de las sesiones, 32 bytes o más. **Obligatoria.** Al cambiarla, los accesos se renuevan solos con la cookie. | — |
| `CORS_ALLOWED_ORIGINS` | Orígenes que pueden usar la API y renovar la sesión, separados por comas. En producción, la URL pública. | `localhost` |
| `WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGINS` | Dominio y orígenes de las llaves de acceso. Cambiar el dominio inutiliza las que existan. | `loopdeck.raclos.es` |
| `APP_PUBLIC_URL` | URL que llevan los enlaces de los correos. | `https://loopdeck.raclos.es` |
| `GOOGLE_CLIENT_ID` | Acceso con Google. | El de LoopDeck |
| `RESEND_API_KEY`, `MAIL_FROM` | Correo. Sin la clave no se envía nada, tampoco los avisos. | Sin correo |
| `ALERT_EMAIL` | Quién recibe un aviso con 5 fallos del servidor o de la IA en 10 minutos, o al agotar el presupuesto de IA; como mucho, uno por hora. También si alguien denuncia una respuesta de la IA (sin su contenido) o si la base de datos pasa de `DB_SIZE_ALERT_MB`. | Sin avisos |
| `DB_SIZE_ALERT_MB` | Tamaño de la base de datos desde el que se avisa, una vez por semana. Ponlo por debajo del máximo de tu plan. Con 0 no se avisa. | 400 |
| `GEMINI_API_KEY` | Funciones de IA. | Sin IA |
| `GEMINI_MODEL`, `GEMINI_FALLBACK_MODELS`, `GEMINI_DEFINITION_MODEL`, `GEMINI_THINKING_LEVEL` | Modelos y nivel de razonamiento. | Ver [`application.yml`](../backend/src/main/resources/application.yml) |
| `AI_DAILY_BUDGET`, `AI_DAILY_BUDGET_PER_USER` | Unidades de IA al día, en total y por cuenta: una definición gasta 1, el tutor 2 y una lista de términos 8. | 2000 y 500 |
| `STUDY_ZONE` | Zona horaria del día de estudio, que empieza a las 4:00, para las cuentas cuyo dispositivo no ha mandado la suya. | `Europe/Madrid` |
| `APP_VERSION` | Lo que responde `/api/version`. En Render no hace falta: usa `RENDER_GIT_COMMIT`. | Commit de Render o Railway |
| `RATE_LIMIT_TRUSTED_PROXY_HOPS` | Saltos de proxy de confianza para saber la IP real. | 1 |
| `RATE_LIMIT_ENABLED`, `RATE_LIMIT_CAPACITY`, `RATE_LIMIT_TOKENS` | Límite de peticiones por IP. | Activo, 100 y 10 |
| `DB_POOL_MIN_IDLE` | Conexiones que se mantienen abiertas sin uso. Más de 0 impide que Neon se duerma. | 0 |
| `PORT` | Puerto del servidor. Render lo define. | 8080 |
| `JDK_JAVA_OPTIONS` | Memoria y compilador de Java; la imagen los ajusta a 512 MB y poca CPU. Si contratas más memoria, súbela aquí sin reconstruir; con una CPU entera o más, quita `-XX:TieredStopAtLevel=1`. | Ver [`Dockerfile`](../Dockerfile) |

## Denuncias de respuestas de la IA

El tutor permite denunciar una respuesta. Se guarda en la tabla `ai_reports` 180 días, o hasta que se borre la cuenta, y con `ALERT_EMAIL` llega un aviso. Para leerlas: `SELECT created_at, reason, message FROM ai_reports ORDER BY created_at DESC;`

## Memoria y apagado

La imagen está ajustada a un contenedor de 512 MB: la mitad para los datos de la aplicación y el resto acotado. Recién arrancada ocupa unos 250 MB y se queda entre 400 y 460 bajo carga. El contenido de las notas se lee por partes y con un tope común (24 MB a la vez, 8 por cuenta; `ContentMemory`): quien no cabe espera unos segundos y, si sigue sin haber sitio, recibe un 429. Las descargas de datos se preparan de una en una. Probado con una cuenta de 92 MB en fotos y con notas de 1,4 MB. Si contratas más memoria, esos topes se pueden subir a la par. Si aun así se agota la memoria, el proceso termina (código 3) y la plataforma lo reinicia, en vez de quedarse a medias.

Al parar, el servidor deja de aceptar peticiones y termina las que tenga en curso, hasta 20 segundos.

## Copias de seguridad

Hay dos vías, y conviene tener las dos: el historial de Neon, para volver a un momento reciente, y una copia cifrada fuera de Neon, por si se pierde la cuenta o el proyecto.

Los scripts necesitan Docker y `gpg` (viene con Git para Windows; se ejecutan desde Git Bash).

```bash
export COPIA_CLAVE='una frase larga'       # guárdala en el gestor de contraseñas
export DATABASE_URL='postgresql://usuario:contraseña@host/base?sslmode=require'
scripts/copias/copiar.sh /ruta/privada     # deja loopdeck-<fecha>-pg<versión>.dump.gpg
scripts/copias/probar.sh /ruta/privada/loopdeck-….dump.gpg
```

**Cuándo:** una vez por semana y antes de cada despliegue con migraciones. Lo que se perdería al restaurar es lo guardado desde la última copia, así que espaciarlas más es aceptar perder más. Prueba una restauración al menos cada tres meses. Los scripts no se programan solos: pon un recordatorio o una tarea en un equipo tuyo.

- En Neon usa la conexión **directa**, sin `-pooler` en el host: `pg_dump` no funciona bien a través del pooler.
- `copiar.sh` cifra con AES-256 al vuelo: el volcado nunca toca el disco sin cifrar. Sin `COPIA_CLAVE`, la copia no se puede abrir.
- `probar.sh` restaura la copia en un PostgreSQL desechable y compara las filas de cada tabla con `DATABASE_URL`. Una copia que no se ha probado no cuenta.
- La copia tiene los datos de todos los usuarios. Guárdala en un sitio privado; **nunca en este repositorio ni como artefacto de GitHub Actions**, que son públicos. Borra las que tengan más de 30 días: quien elimina su cuenta sigue en las copias hechas antes, y ese es el plazo que da la política de privacidad.

### Restaurar

1. **Error reciente:** en Neon (vale también el paso 3), crea una rama desde un momento anterior al fallo, comprueba los datos en ella y apunta `SPRING_DATASOURCE_*` a esa rama. La original queda intacta por si te equivocas.
2. **Desde una copia cifrada:** crea una base de datos **vacía** y restaura en ella. El script se niega a escribir si ya hay tablas, y restaura todo o nada:

   ```bash
   export DATABASE_URL='postgresql://…la base vacía…'
   scripts/copias/restaurar.sh /ruta/privada/loopdeck-….dump.gpg
   ```

3. **Antes de abrirla al público, limpia lo que vuelve del pasado.** La copia no sabe lo que ocurrió después: devuelve cuentas ya borradas, sesiones cerradas, contraseñas cambiadas y llaves de acceso anuladas, quizá por un robo.

   ```sql
   -- En la base restaurada: nadie entra con una sesión, un enlace o un alta de llave de entonces.
   TRUNCATE refresh_tokens, password_reset_tokens, passkey_challenges;
   ```

   Si aún puedes leer la base dañada, saca de ella las cuentas que existían (`SELECT id FROM users`) y borra de la restaurada las que no estén: sus dueños pidieron borrarlas. Compara también `password_hash` y `passkeys`, y conserva lo de la dañada, que es lo más reciente. Si no puedes leerla, avisa a los usuarios de que revisen su contraseña y sus llaves de acceso, y de que vuelvan a borrar su cuenta si lo habían hecho.
4. Apunta `SPRING_DATASOURCE_*` a la base restaurada y despliega. Flyway aplica las migraciones que falten.
5. Entra en la app y comprueba mazos, repasos y un documento. Se pierde lo guardado después de la copia; los repasos que siguieran sin enviar en cada dispositivo se envían solos.
