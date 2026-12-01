#!/usr/bin/env node
/**
 * Añade lo nativo de LoopDeck al proyecto que genera Bubblewrap: «Continuar con Google» con el
 * selector de cuentas de Android (Credential Manager), la pantalla de arranque con la marca en claro
 * y oscuro y la capa monocroma del icono (iconos temáticos de Android 13).
 *
 * `bubblewrap update` rehace el proyecto Gradle a partir de twa-manifest.json y borra lo que no
 * sale de sus plantillas, así que hay que volver a aplicarlo después de cada `update`:
 *
 *   node native-login/apply.mjs
 *
 * Copia GoogleSignInActivity.java, las reglas de R8 y las imágenes de res/, registra la Activity en
 * el manifiesto y añade las dependencias a app/build.gradle. Se puede ejecutar varias veces: no
 * duplica nada.
 */
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, "..", "app");
const PACKAGE_DIR = ["es", "raclos", "loopdeck", "twa"];
const MARK = "loopdeck-native-login";
const SPLASH_MARK = "loopdeck-splash";
const MONO_MARK = "loopdeck-monochrome";

const CREDENTIALS_VERSION = "1.5.0";
const GOOGLEID_VERSION = "1.1.1";

function fail(message) {
  console.error(`native-login: ${message}`);
  process.exit(1);
}

function patch(file, edit, mark = MARK) {
  const before = readFileSync(file, "utf8");
  if (before.includes(mark)) return false;
  const after = edit(before);
  if (after === before) fail(`no se ha encontrado dónde tocar ${file}`);
  writeFileSync(file, after);
  return true;
}

// La web sabe qué versión de la app la abre por `version=` en la URL de inicio (aviso de versión
// nueva y versión apuntada en la cuenta): tiene que ser el mismo número que el versionCode.
const twa = JSON.parse(
  readFileSync(join(here, "..", "twa-manifest.json"), "utf8"),
);
const startVersion = new URL(
  twa.startUrl,
  "https://loopdeck.raclos.es",
).searchParams.get("version");
if (startVersion !== String(twa.appVersionCode)) {
  fail(
    `startUrl lleva version=${startVersion} y appVersionCode es ${twa.appVersionCode}: ` +
      "ponlos iguales en twa-manifest.json",
  );
}

if (!existsSync(join(app, "build.gradle"))) {
  fail(
    "no está el proyecto de Bubblewrap: ejecuta antes `bubblewrap update` en android/",
  );
}

copyFileSync(
  join(here, "GoogleSignInActivity.java"),
  join(app, "src", "main", "java", ...PACKAGE_DIR, "GoogleSignInActivity.java"),
);
copyFileSync(
  join(here, "proguard-native-login.pro"),
  join(app, "proguard-native-login.pro"),
);

const manifest = patch(join(app, "src", "main", "AndroidManifest.xml"), (xml) =>
  xml.replace(
    /(\s*)<\/application>/,
    `
        <!-- ${MARK}: selector de cuentas de Google nativo (android/native-login). -->
        <activity android:name=".GoogleSignInActivity"
            android:exported="true"
            android:theme="@android:style/Theme.Translucent.NoTitleBar"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboardHidden|uiMode">
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="loopdeck-auth" android:host="google" />
            </intent-filter>
        </activity>
$1</application>`,
  ),
);

// Pantalla de arranque: la marca sin fondo (oscura en claro y clara en oscuro) en vez del icono con
// su cuadrado crema, sobre un fondo que sigue el modo oscuro del móvil. Y la capa monocroma del
// icono para los iconos temáticos de Android 13. Las imágenes salen de make_splash.py.
const res = join(app, "src", "main", "res");
cpSync(join(here, "res"), res, { recursive: true });
mkdirSync(join(res, "values-night"), { recursive: true });
writeFileSync(
  join(res, "values-night", "loopdeck-colors.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<!-- ${SPLASH_MARK}: fondo de la pantalla de arranque en modo oscuro (android/native-login). -->
<resources>
    <color name="backgroundColor">#0F172A</color>
</resources>
`,
);
const monochrome = patch(
  join(res, "mipmap-anydpi-v26", "ic_launcher.xml"),
  (xml) =>
    xml.replace(
      /(\s*)<\/adaptive-icon>/,
      `
    <!-- ${MONO_MARK} -->
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />$1</adaptive-icon>`,
    ),
  MONO_MARK,
);

const gradle = patch(join(app, "build.gradle"), (text) => {
  if (
    !/minifyEnabled true/.test(text) ||
    !/androidbrowserhelper:androidbrowserhelper:/.test(text)
  ) {
    return text;
  }
  return text
    .replace(
      /(minifyEnabled true)/,
      `$1\n            // ${MARK}\n            proguardFiles 'proguard-native-login.pro'`,
    )
    .replace(
      /(implementation 'com\.google\.androidbrowserhelper:androidbrowserhelper:[^']+')/,
      `$1

    // ${MARK}: selector de cuentas de Google nativo (android/native-login).
    implementation 'androidx.credentials:credentials:${CREDENTIALS_VERSION}'
    implementation 'androidx.credentials:credentials-play-services-auth:${CREDENTIALS_VERSION}'
    implementation 'com.google.android.libraries.identity.googleid:googleid:${GOOGLEID_VERSION}'`,
    );
});

console.log(
  manifest || monochrome || gradle
    ? "native-login: aplicado al proyecto de Bubblewrap."
    : "native-login: ya estaba aplicado (Java, reglas e imágenes copiados de nuevo).",
);
