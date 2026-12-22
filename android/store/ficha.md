# Ficha de LoopDeck en Google Play

Todo lo que pide Play Console para dar de alta la app, listo para copiar. La app solo está en
español, así que la ficha va solo en español (España, `es-ES`), que es también el idioma
predeterminado.

## Datos de la app

| Campo                    | Valor                                                    |
| ------------------------ | -------------------------------------------------------- |
| Nombre de la app (≤30)   | `LoopDeck: flashcards y repaso` (29)                     |
| Paquete                  | `es.raclos.loopdeck.twa`                                 |
| Idioma predeterminado    | Español (España) – es-ES                                 |
| App o juego              | App                                                      |
| Gratuita o de pago       | Gratuita                                                 |
| Categoría                | Educación                                                |
| Etiquetas                | Educación, Productividad (y las de estudio que ofrezca Play) |
| Correo de contacto       | raclosdev@gmail.com                                      |
| Sitio web                | https://loopdeck.raclos.es                               |
| Política de privacidad   | https://loopdeck.raclos.es/privacidad                    |
| Borrar la cuenta (URL)   | https://loopdeck.raclos.es/privacidad#borrar-cuenta      |

## Descripción breve (≤80)

```
Estudia con flashcards y repetición espaciada: tests, apuntes y tutor IA.
```

(73 caracteres)

## Descripción completa (≤4000)

```
LoopDeck reúne tu temario y tu repaso en un solo sitio. Crea mazos de tarjetas, estúdialos de varias formas y deja que la repetición espaciada te diga qué toca repasar cada día.

PREPARA EL TEMARIO
• Tarjetas de pregunta y respuesta, reversibles o con huecos (cloze).
• Imágenes y etiquetas en cada tarjeta, y un explorador para buscar en todo tu material.
• Vincula tus apuntes en DOCX a cada mazo para tenerlos a mano mientras estudias.
• Plantillas listas para empezar: capitales y banderas del mundo.

ESTUDIA A TU MANERA
• Repaso espaciado: las tarjetas que tocan hoy, en el orden que más te ayuda a retenerlas.
• Guía de estudio: lee preguntas y respuestas antes de ponerte a prueba.
• Modo paseo: recorre las tarjetas a tu ritmo, sin calificarlas.
• Test de cuatro opciones y test por bloques para avanzar paso a paso.
• Tutor IA: pregunta tus dudas sobre el contenido del mazo.

REPASA CUANDO TOCA
• Valora cuánto recuerdas cada tarjeta y el algoritmo FSRS-6 programa el siguiente repaso: lo que fallas vuelve pronto; lo que sabes, cada vez más tarde.
• ¿Prefieres otra fecha? Elige tú el intervalo, y deshaz el último repaso si te equivocas.
• Consulta cuántas tarjetas nuevas, en aprendizaje y para repasar tienes en cada mazo.

PREPARA MATERIAL CON IA
• Escribe una lista de términos y la IA te propone las definiciones y crea las tarjetas.

TU CUENTA, EN TODOS TUS DISPOSITIVOS
• Entra con Google, con tu correo o con huella y llave de acceso.
• La misma cuenta en el móvil y en el ordenador (loopdeck.raclos.es), con tema claro y oscuro.
• Descarga todos tus datos o borra tu cuenta cuando quieras desde Configuración.

Sin anuncios y gratis. LoopDeck es un proyecto personal en desarrollo continuo: si algo no te funciona o echas algo en falta, escribe a raclosdev@gmail.com.
```

## Gráficos

| Recurso                    | Archivo                                    | Requisito de Play                |
| -------------------------- | ------------------------------------------ | -------------------------------- |
| Icono                      | `icon-512.png`                             | 512 × 512 PNG, ≤1 MB             |
| Gráfico destacado          | `feature-graphic.png`                      | 1024 × 500 PNG/JPG               |
| Capturas de teléfono (6)   | `screenshots/01-mazos.png` … `06-estadisticas.png` | 2–8, 1080 × 2160 (relación 1:2) |

Las capturas son la app real con datos de ejemplo, como la ve la app de Android; se rehacen con
`node docs/screenshots/capture.mjs --play` (con el servidor de desarrollo abierto) y el icono y el
gráfico con `node android/store/make_graphics.mjs`.

## Contenido de la app (Play Console → Política → Contenido de la app)

### Acceso a la app

Toda la funcionalidad necesita iniciar sesión. Elige «Toda la funcionalidad o parte de ella está
restringida» y añade unas instrucciones con una cuenta de prueba **creada por ti** (correo y
contraseña, no la de Google):

```
Abre la app, pulsa en el campo Email y escribe el correo de la cuenta de prueba, luego la contraseña, y pulsa «Iniciar sesión». La cuenta ya tiene mazos creados para probar el repaso, los tests y las estadísticas.
```

### Anuncios

No, la app no contiene anuncios.

### Clasificación de contenido (cuestionario IARC)

- Categoría: **Referencia, noticias o educación**.
- Violencia, miedo, sexualidad, lenguaje soez, sustancias controladas, apuestas o juegos de azar,
  humor crudo: **No** a todo.
- ¿Los usuarios pueden interactuar o intercambiar contenido entre sí? **No** (cada cuenta solo ve
  su material).
- ¿Comparte la ubicación del usuario con otros? **No**.
- ¿Permite comprar productos digitales? **No**.
- ¿Contenido generado con IA? **Sí**: el tutor IA y la creación de definiciones y tarjetas usan
  Google Gemini para generar texto educativo a petición del usuario, sobre su propio material.
- ¿Es un navegador web o buscador? **No**.

Resultado esperado: PEGI 3 / Todos.

### Público objetivo

Grupos de edad: **16-17** y **18 o más**. No marcar ningún grupo de menores de 13 (activaría la
política de Familias). La app no está diseñada para niños ni les atrae de forma especial.

### Seguridad de los datos

Preguntas generales:

- ¿Recoge o comparte la app alguno de los tipos de datos obligatorios? **Sí**.
- ¿Todos los datos se cifran en tránsito? **Sí** (HTTPS).
- ¿Ofreces una forma de que los usuarios soliciten la eliminación de sus datos? **Sí**: en la app
  (Configuración → borrar cuenta) y en https://loopdeck.raclos.es/privacidad#borrar-cuenta.
- ¿Se puede crear una cuenta en la app? **Sí**, con correo y contraseña o con Google.

Datos recogidos (ninguno se **comparte** con terceros: Google Gemini, Resend, Render, Neon y
Cloudflare son proveedores que tratan los datos por cuenta de LoopDeck, y Play no lo cuenta como
compartir). Tiene que decir lo mismo que la política de privacidad:

| Tipo de datos                                   | Recogido | Obligatorio | Tratamiento efímero | Finalidad                                  |
| ----------------------------------------------- | -------- | ----------- | ------------------- | ------------------------------------------ |
| Información personal → Nombre                   | Sí       | Sí          | No                  | Funciones de la app, Gestión de la cuenta  |
| Información personal → Dirección de correo      | Sí       | Sí          | No                  | Funciones de la app, Gestión de la cuenta  |
| Información personal → ID de usuario            | Sí       | Sí          | No                  | Funciones de la app, Gestión de la cuenta  |
| Fotos y vídeos → Fotos                          | Sí       | No (opcional) | No                | Funciones de la app (fotos de la galería en las tarjetas) |
| Archivos y documentos → Archivos y documentos   | Sí       | No (opcional) | No                | Funciones de la app (apuntes DOCX)         |
| Actividad en la app → Interacciones con la app  | Sí       | Sí          | No                  | Funciones de la app (historial de repasos) |
| Actividad en la app → Otro contenido generado por el usuario | Sí | Sí  | No                  | Funciones de la app (mazos y tarjetas)     |
| Información y rendimiento de la app → Registros de fallos | Sí | Sí  | No                  | Estadísticas (mensaje técnico del error, sin cuenta ni contenido) |
| Información y rendimiento de la app → Diagnóstico | Sí     | Sí          | No                  | Estadísticas (velocidad de carga por pantalla, sin cuenta) |
| Información y rendimiento de la app → Otros datos de rendimiento | Sí | Sí | No              | Funciones de la app (versión de la app de Android) |

No se recogen: ubicación, contactos, vídeos, audio, salud, finanzas, mensajes, historial web,
identificadores del dispositivo ni datos de publicidad. Las fotos solo llegan al servidor si se añaden
a una tarjeta con «Galería» o pegándolas. La IP solo se usa al momento
para limitar peticiones (tratamiento efímero, no hace falta declararla).

### Otras declaraciones

- App de noticias: **No**. App gubernamental: **No**. Funciones financieras: **Ninguna**.
- App de salud: **No**. VPN: **No**. Permisos sensibles: la app no pide ninguno (ni ubicación, ni
  notificaciones, ni almacenamiento).
- ID de publicidad: **No** usa el ID de publicidad.

## Cuestionario para pedir acceso a producción

Play lo pide al terminar la prueba cerrada (12 testers durante 14 días seguidos). Ajusta las
respuestas a lo que haya pasado de verdad durante la prueba.

**¿Cómo conseguiste testers?** (Reclutamiento)

```
Invité a amigos, compañeros de estudio y familiares que preparan exámenes y oposiciones, a través de un grupo de Google en el que se apuntaron. También compartí el enlace de la prueba con usuarios de la versión web de LoopDeck.
```

**¿Cómo usaron la app los testers?** (Interacción)

```
Crearon sus propios mazos o importaron plantillas, estudiaron a diario con el repaso espaciado y probaron los tests de opciones, el modo por bloques y el tutor IA. Entraron con Google desde el selector de cuentas del móvil y con correo y contraseña.
```

**¿Qué opiniones recibiste y cómo las recogiste?**

```
Recogí comentarios por correo y en conversaciones con los testers, además de los comentarios privados de Google Play. Lo más comentado fue [resume aquí lo que te digan, por ejemplo el tamaño de los botones de valoración o la claridad del recuento de tarjetas pendientes].
```

**¿Qué cambios hiciste a partir de la prueba?**

```
[Enumera los cambios publicados durante la prueba.] La mayor parte de la app es web y se actualiza al desplegar, así que los arreglos llegaron a los testers sin tener que actualizar la app.
```

**¿A quién va dirigida la app?**

```
Estudiantes de secundaria, universidad y oposiciones, y cualquier persona que quiera memorizar vocabulario, fechas o conceptos con repetición espaciada.
```

**¿Qué valor aporta?**

```
Junta en un mismo sitio el temario (tarjetas y apuntes) y la práctica (repaso espaciado con FSRS-6, tests y tutor IA), gratis y sin anuncios, con la misma cuenta en el móvil y en el ordenador.
```

**¿Cuántas instalaciones esperas el primer año?** Elige el tramo más bajo que ofrezca (0–10 000).

**¿Está lista para producción?**

```
Sí. Durante la prueba los testers usaron la app a diario sin fallos bloqueantes, y los problemas encontrados ya están corregidos.
```
