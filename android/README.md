# App de Android (Google Play)

La app de Android es una [Trusted Web Activity](https://developer.chrome.com/docs/android/trusted-web-activity):
abre `https://loopdeck.raclos.es/?app=android&login=nativo&version=<versionCode>` a pantalla
completa con Chrome y se actualiza con cada despliegue de la web. Solo hay que publicar otra
versión en Play para cambiar el icono, el nombre, los colores o el código nativo. Es el mismo
enfoque que la app de PorrApp.

- Paquete: `es.raclos.loopdeck.twa`. `minSdkVersion` 24 (Android 7), el mínimo de
  androidbrowserhelper.
- Pantalla de arranque con la marca sin fondo: negra sobre el gris cálido de la app (`#F4F3F0`) en
  modo claro y blanca sobre casi negro (`#0E1014`) en modo oscuro, los mismos colores que la web. Icono adaptativo con capa monocroma para los iconos temáticos de Android 13.
  Las imágenes salen del icono con `native-login/make_splash.py`.
- Sin notificaciones: LoopDeck no envía avisos, así que la app no pide ese permiso
  (`enableNotifications: false`).

## Qué cambia en la web dentro de la app

`frontend/src/services/androidApp.ts` detecta que la web va dentro de la app (`?app=android` o el
referrer `android-app://es.raclos.loopdeck.twa`) y entonces:

- Sin sesión se abre la portada, igual que en la web; «Iniciar sesión» abre encima el acceso único (entrar o crear la cuenta), con la nota de privacidad.
- Nunca se ofrece «Instalar app».
- Con sesión, apunta en la cuenta qué versión de la app se usa (`PUT /api/users/me/android-app`,
  columnas `users.android_app_version` y `android_app_seen_at`).
- Si la versión instalada es menor que `LATEST_ANDROID_VERSION`, muestra un aviso con un botón a
  la ficha de Google Play (como mucho una vez al día).

LoopDeck no tiene pagos, donaciones ni precios, así que no hay nada que ocultar por las normas de
cobro de Google Play.

## Acceso con Google nativo

El único código nativo es «Continuar con Google» (`native-login/GoogleSignInActivity.java`): una
pantalla transparente que abre el selector de cuentas de Android (Credential Manager) y devuelve el
ID token a la web en el fragmento de la URL. `?login=nativo` le dice a la web que esta versión de la
app lo trae. El flujo está explicado en `frontend/src/services/androidGoogleSignIn.ts`; si el
selector falla, la web vuelve al botón de Google de siempre.

El token se pide para el cliente OAuth **web** de LoopDeck
(`498045926443-f4bj…apps.googleusercontent.com`), así que el backend lo valida como siempre. Para
que Google reconozca la app hay además clientes OAuth **Android**, uno por huella SHA-1 (ver más abajo).

## Versiones

El repositorio está en la **versión 4 (1.0.3)**: `appVersionCode` en `twa-manifest.json`. La que tiene
cada persona sale de Play Console, no de aquí.

| Versión   | Qué cambió                                                                                    |
| --------- | --------------------------------------------------------------------------------------------- |
| 1 (1.0.0) | Primera. Se cerraba al abrirla (ver `enableSiteSettingsShortcut` más abajo).                   |
| 2 (1.0.1) | Arregla el cierre al abrir.                                                                   |
| 3 (1.0.2) | Icono nuevo, en claro y oscuro.                                                               |
| 4 (1.0.3) | Icono y pantalla de arranque en blanco y negro, sin el crema.                                 |

Los colores de `twa-manifest.json` y `native-login/apply.mjs` ya son los del diseño actual, pero se
aplicarán al compilar la siguiente versión: la 4 lleva los anteriores.

## Generar el paquete

Requiere Node, Bubblewrap (`npm i -g @bubblewrap/cli`) y Python con Pillow solo si cambia el
icono. La primera vez, Bubblewrap ofrece descargar el JDK y el SDK de Android. Desde PowerShell:

```powershell
cd android
.\build-native.ps1
```

El script hace, con las contraseñas de la clave guardadas cifradas con DPAPI en `.claves-firma`
(las pide la primera vez si no existe):

```sh
bubblewrap update --skipVersionUpgrade   # rehace el proyecto Gradle a partir de twa-manifest.json
node native-login/apply.mjs              # añade el acceso nativo, la pantalla de arranque y el icono temático
bubblewrap build --skipPwaValidation     # genera app-release-bundle.aab firmado
```

`bubblewrap update` borra lo que no sale de sus plantillas: hay que ejecutar
`native-login/apply.mjs` después de cada `update` (no duplica nada si se repite). Si
`bubblewrap build` pregunta si regenerar el proyecto, contesta que no.

Para cada versión nueva, sube `appVersionCode` y `appVersionName` en `twa-manifest.json` y el
`version=` de `startUrl` al mismo número (`apply.mjs` lo comprueba). Cuando Google apruebe la
versión, sube `LATEST_ANDROID_VERSION` en `frontend/src/services/androidApp.ts` para que las
anteriores vean el aviso de actualizar. Hoy es 3: la 4 no consta como aprobada.

### La clave de subida

`loopdeck-upload.keystore` (alias `loopdeck-upload`) firma lo que se sube a Play. **No se sube al
repositorio** (el `.gitignore` de esta carpeta solo deja pasar la configuración, el código nativo y
la ficha). Se generó el 1 de diciembre de 2026 con una contraseña aleatoria, la misma para el
almacén y la clave, guardada cifrada en `.claves-firma`. Para verla y guardarla en tu gestor de
contraseñas:

```powershell
$g = Get-Content .claves-firma; [System.Net.NetworkCredential]::new('', (ConvertTo-SecureString $g[0])).Password
```

Haz copia del `.keystore` y de esa contraseña fuera del equipo: `.claves-firma` solo lo puede
descifrar tu usuario de Windows en este PC. Si se perdieran, Play permite cambiar la clave de
subida desde _Integridad de la app_ (con Play App Signing la clave de firma de la app la guarda
Google).

Huellas de la clave de subida:

- SHA-1: `E9:B9:95:5A:48:42:17:4A:B8:25:F6:CF:C7:04:D1:B6:25:4F:42:EE`
- SHA-256: `E6:55:7F:27:52:84:88:A2:09:C7:4E:7D:57:5E:94:5E:F6:18:C2:57:D5:EF:B7:8F:9B:36:78:45:E4:B0:9F:FE`

## Verificar el dominio (Digital Asset Links)

Sin esto la app muestra la barra de direcciones de Chrome. `frontend/public/.well-known/assetlinks.json`
lleva las huellas SHA-256 de las tres claves de firma de apps de Google Play (la clásica, la
poscuántica y la original) y la de la clave de subida (para los `.apk` instalados a mano). Están en
Play Console → _Protegida con Play_ → _Firma de aplicaciones_.

Huellas de la firma de apps de Google Play (app id 4973645671086365226):

| Clave       | SHA-256                                                                                           | SHA-1                                                         |
| ----------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Clásica     | `BB:32:A8:0C:CF:B8:9D:E2:E7:80:9A:7E:F3:D1:51:87:83:9A:B3:50:12:3C:31:C0:5F:EF:03:45:16:7B:51:15` | `AB:5C:C6:FE:82:05:B6:38:85:45:BA:DC:FE:BA:4F:26:A0:96:C9:4E` |
| Poscuántica | `AE:1C:51:0E:82:98:E9:F0:27:CC:C7:78:86:0B:0E:50:FD:A7:92:82:1A:92:81:F7:70:EE:62:72:2D:18:88:E6` | `FA:C3:1C:68:1C:DB:97:44:29:C6:79:16:2A:9D:3A:32:13:2E:33:F6` |
| Original    | `6B:21:E7:3B:B6:21:0A:1B:D9:0F:D8:B1:E5:4F:83:93:62:7F:E7:81:19:36:7C:7F:44:B6:23:C3:6B:DC:72:84` | `6E:29:87:0A:7A:86:3C:ED:06:17:AB:74:E9:FB:62:5B:4E:3F:87:2C` |

Si Play cambia o añade una clave, añade su SHA-256 a `assetlinks.json` y su SHA-1 como cliente OAuth
Android (ver abajo).

## Ficha de Google Play

Todo está en [`store/`](store): textos, respuestas de los cuestionarios (clasificación de
contenido, seguridad de los datos, público objetivo, acceso a producción) en
[`store/ficha.md`](store/ficha.md), el icono de 512 × 512, el gráfico destacado de 1024 × 500 y seis
capturas reales de 1080 × 2160. La política de privacidad está en
https://loopdeck.raclos.es/privacidad (`frontend/src/pages/PrivacyPage.tsx`).

## Estado en Google Play y Google Cloud

Hecho el 1 de diciembre de 2026 en la cuenta de desarrollador RaclosDEV:

- **Play Console** — app «LoopDeck: flashcards y repaso» (id 4973645671086365226), gratuita, en
  español, categoría Educación. Ficha con textos, icono, gráfico destacado y seis capturas.
  _Contenido de la app_ completo: privacidad, sin anuncios, sin ID de publicidad, no gubernamental,
  sin funciones financieras ni de salud, IARC (PEGI 3), público de 16-17 y 18+, seguridad de los
  datos con la URL de borrado de cuenta.
- **Datos de inicio de sesión** — cuenta de revisión `raclosdev+playreview@gmail.com`, sin
  contraseña: la pones tú en Play Console (_Contenido de la app_ → _Datos de inicio de sesión_) y
  la cuenta tiene que existir en LoopDeck con correo y contraseña y algún mazo.
- **Prueba cerrada «Alpha»** — 178 países, testers del grupo `porrapp-testers@googlegroups.com`
  (el mismo de PorrApp, Ascension y la cartera). La versión 1 (1.0.0) se cerraba al abrirla (ver
  abajo): hay que publicar la última del repositorio. Falta pulsar _Enviar cambios a revisión_ en _Resumen de
  publicación_.
- **Google Cloud** (proyecto `498045926443`, «MiPorra», consentimiento en producción) — cuatro
  clientes OAuth Android para `es.raclos.loopdeck.twa`, uno por SHA-1: Play clásica, poscuántica,
  original y clave de subida. No hay que copiar sus ids en ningún sitio.
- **Firebase** — no hace falta: LoopDeck no tiene avisos.

> **`enableSiteSettingsShortcut` tiene que estar a `true`** en `twa-manifest.json`. Con `false`
> Bubblewrap no declara `ManageDataLauncherActivity` en el manifiesto, pero el `LauncherActivity`
> de androidbrowserhelper la sigue usando y la app se cierra al abrirla
> (`Component class … does not exist`). Le pasó a la versión 1.

## Pasos manuales pendientes

1. **Contraseña de la cuenta de revisión** — crea la cuenta en LoopDeck si no existe y pon su
   contraseña en _Datos de inicio de sesión_.
2. **Enviar a revisión** — _Resumen de publicación_ → _Enviar cambios a revisión_. Comparte con
   los testers el enlace de inscripción (https://play.google.com/apps/testing/es.raclos.loopdeck.twa).
   Las cuentas personales necesitan 12 testers apuntados durante 14 días seguidos antes de pedir
   producción.
3. **Acceso a producción** — pasados los 14 días, _Panel_ → _Solicitar acceso a producción_, con
   las respuestas preparadas en `store/ficha.md`.
