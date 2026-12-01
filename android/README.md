# App de Android (Google Play)

La app de Android es una [Trusted Web Activity](https://developer.chrome.com/docs/android/trusted-web-activity):
abre `https://loopdeck.raclos.es/?app=android&login=nativo&version=<versionCode>` a pantalla
completa con Chrome y se actualiza con cada despliegue de la web. Solo hay que publicar otra
versión en Play para cambiar el icono, el nombre, los colores o el código nativo. Es el mismo
enfoque que la app de PorrApp.

- Paquete: `es.raclos.loopdeck.twa`. `minSdkVersion` 24 (Android 7), el mínimo de
  androidbrowserhelper.
- Pantalla de arranque con la marca sin fondo: oscura sobre papel en modo claro y clara sobre azul
  noche en modo oscuro. Icono adaptativo con capa monocroma para los iconos temáticos de Android 13.
  Las imágenes salen del icono con `native-login/make_splash.py`.
- Sin notificaciones: LoopDeck no envía avisos, así que la app no pide ese permiso
  (`enableNotifications: false`).

## Qué cambia en la web dentro de la app

`frontend/src/services/androidApp.ts` detecta que la web va dentro de la app (`?app=android` o el
referrer `android-app://es.raclos.loopdeck.twa`) y entonces:

- Sin sesión no hay portada ni demo: se abre directamente el acceso, con la nota de privacidad.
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
que Google reconozca la app hace falta además un cliente OAuth **Android** (ver pasos manuales).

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
anteriores vean el aviso de actualizar.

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
ya lleva la huella SHA-256 de la clave de subida (sirve para los `.apk` instalados a mano). Falta la
de Play:

1. En Play Console → _Integridad de la app_ → _Firma de apps_, copia la huella SHA-256 del
   certificado de firma de apps de Google.
2. Añádela a `sha256_cert_fingerprints` en `frontend/public/.well-known/assetlinks.json`, junto a
   la que ya hay.
3. Tras desplegar, comprueba que `https://loopdeck.raclos.es/.well-known/assetlinks.json` responde
   con las dos.

## Ficha de Google Play

Todo está en [`store/`](store): textos, respuestas de los cuestionarios (clasificación de
contenido, seguridad de los datos, público objetivo, acceso a producción) en
[`store/ficha.md`](store/ficha.md), el icono de 512 × 512, el gráfico destacado de 1024 × 500 y seis
capturas reales de 1080 × 2160. La política de privacidad está en
https://loopdeck.raclos.es/privacidad (`frontend/src/pages/PrivacyPage.tsx`).

## Pasos manuales pendientes

Necesitan tu cuenta, así que no los hace nadie más:

1. **Cliente OAuth Android** — en [Google Cloud Console](https://console.cloud.google.com/apis/credentials),
   en el proyecto `498045926443` (el mismo del cliente web de LoopDeck y de PorrApp): _Crear
   credenciales_ → _ID de cliente de OAuth_ → tipo **Android**, paquete `es.raclos.loopdeck.twa`,
   huella SHA-1 de la clave de subida (arriba). Cuando Play dé la huella SHA-1 de la firma de apps
   de Google (_Integridad de la app_ → _Firma de apps_), crea un segundo cliente Android igual con
   ella: es la que llevan las instalaciones desde Play. No hay que copiar el id de esos clientes en
   ningún sitio. Sin ellos el selector nativo falla y la app pasa al botón de Google de la web.
2. **Firebase / `google-services.json`** — no hace falta: LoopDeck no tiene avisos.
3. **Alta en Play Console** — _Crear app_ → nombre `LoopDeck: flashcards y repaso`, español
   (España), app, gratuita. Rellena la ficha y el _Contenido de la app_ con `store/ficha.md`.
   Crea antes una cuenta de prueba de LoopDeck (correo y contraseña) con algún mazo para las
   instrucciones de _Acceso a la app_.
4. **Prueba cerrada** — _Pruebas_ → _Prueba cerrada_ → crea la pista, añade como testers el
   Google Group de PorrApp, sube `app-release-bundle.aab` (acepta Play App Signing) y envíala a
   revisión. Comparte con los testers el enlace de inscripción. Las cuentas personales necesitan
   12 testers durante 14 días seguidos antes de pedir producción.
5. **Huella de Play en `assetlinks.json`** — el paso 1 de _Verificar el dominio_, en cuanto Play
   muestre la firma de apps (al subir el primer `.aab`).
6. **Acceso a producción** — pasados los 14 días, _Panel_ → _Solicitar acceso a producción_, con
   las respuestas preparadas en `store/ficha.md`.
