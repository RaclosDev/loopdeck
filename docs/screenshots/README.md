# Capturas de LoopDeck

Las imágenes muestran la [demo pública](https://loopdeck.raclos.es/demo) de producción, con sus mazos, recuentos y foto de perfil, en Chromium con emulación móvil de 402 × 874 píxeles CSS. El script captura a densidad 3× (1206 × 2622) y él mismo reduce cada imagen a 804 × 1748 antes de guardarla. La demo no usa cuentas ni datos reales y el tutor IA devuelve una respuesta de ejemplo construida con las tarjetas del mazo; no se generan imágenes con IA.

## Reproducir

Con Node.js 22+, desde la raíz:

```bash
npm --prefix frontend ci
npx --prefix frontend playwright install chromium
node docs/screenshots/capture.mjs
```

Para capturar otro despliegue (por ejemplo, el servidor de desarrollo con su ruta `/demo`), pasa su origen como argumento: `node docs/screenshots/capture.mjs http://127.0.0.1:3000`.

Con `--play` (`node docs/screenshots/capture.mjs --play`) hace las capturas de la ficha de Google Play: las mismas seis pantallas como las ve la app de Android (sin la opción de instalarla), a 400 × 800 píxeles CSS y guardadas a 1080 × 2160, la relación más alargada que admite Play, en [`android/store/screenshots`](../../android/store/screenshots).

El script sobrescribe las seis capturas de esta carpeta. Comprueba que las tipografías de la app (Anton e Inter) estén cargadas, que no queden indicadores de carga, que todas las imágenes hayan cargado y que no haya desbordamiento horizontal; si algo falla, se detiene en lugar de guardar una captura incompleta. Oculta la franja «Modo demo» para que las pantallas se vean como las ve un usuario con su cuenta. El test de opciones usa un barajado con semilla fija para que la pregunta sea siempre la misma. No necesita backend, credenciales ni Gemini.

| Archivo                | Vista móvil                                          |
| ---------------------- | ---------------------------------------------------- |
| `decks-mobile.png`     | Colección de mazos con las tarjetas pendientes hoy.  |
| `study-hub-mobile.png` | Centro de estudio de un mazo.                        |
| `study-mobile.png`     | Respuesta de una tarjeta y controles de repaso.      |
| `quiz-mobile.png`      | Test de cuatro opciones con la respuesta elegida.    |
| `tutor-mobile.png`     | Conversación con el tutor IA sobre el mazo.          |
| `stats-mobile.png`     | Racha, aciertos, repasos de la semana y mazos.       |

Las seis imágenes capturan una pantalla, sin extender la página ni ocultar elementos de la interfaz.

`hero.jpg` combina capturas de esta carpeta en una composición HTML/CSS con marcos de teléfono. El generador compartido `render-showcase.mjs` se mantiene en los [scripts del perfil](https://github.com/RaclosDev/RaclosDev/tree/main/scripts).

Revisa visualmente las imágenes antes de publicarlas si cambia la interfaz. El script usa movimiento reducido; las capturas no representan las animaciones de la app.
