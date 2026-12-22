# Arquitectura de LoopDeck

[Volver al README](../README.md)

LoopDeck separa la interfaz de estudio de la API y de la planificación de repasos. El backend es un monolito Spring Boot con servicios de dominio; PostgreSQL conserva usuarios, material de estudio e historial.

```mermaid
flowchart LR
    User[Usuario: navegador o PWA] --> UI[React + TypeScript]
    UI -->|HTTP /api| API[Spring Boot + Spring Security]
    API --> Study[Mazos, notas y repasos]
    Study --> FSRS[Planificador FSRS-6]
    Study --> DB[(PostgreSQL)]
    API --> AI[Servicio de IA]
    AI --> Gemini[Google Gemini]
    Flyway[Migraciones Flyway] --> DB
```

## Mapa del código

| Ubicación                                                                    | Responsabilidad                                                            |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [`frontend/src/pages`](../frontend/src/pages)                                | Colección, editor, explorador, modos de estudio y estadísticas.            |
| [`frontend/src/components`](../frontend/src/components)                      | Tarjetas, hojas de mazo, navegación, diálogos y controles compartidos.     |
| [`frontend/src/hooks`](../frontend/src/hooks) y [`lib`](../frontend/src/lib) | Consultas, sesión de repaso, preparación de datos e invalidación de caché. |
| [`backend/.../controller`](../backend/src/main/java/com/loopdeck/controller) | Contratos HTTP y validación de entrada.                                    |
| [`backend/.../service`](../backend/src/main/java/com/loopdeck/service)       | Reglas de negocio, autorización de recursos y transacciones.               |
| [`backend/.../repository`](../backend/src/main/java/com/loopdeck/repository) | Acceso a datos con JPA y consultas específicas.                            |
| [`db/migration`](../backend/src/main/resources/db/migration)                 | Evolución versionada del esquema y de los datos.                           |

## Modelo de estudio

Una **nota** almacena el contenido y el tipo de ejercicio. Una **tarjeta** representa una dirección o un hueco concreto que se repasa y planifica de forma independiente. Así, una nota reversible puede generar dos tarjetas sin duplicar su contenido. Los **mazos** agrupan el material y las **revisiones** conservan el historial de cada tarjeta.

La integración de [FSRS-6](../backend/src/main/java/com/loopdeck/service/FsrsSchedulerService.java) calcula intervalos y mantiene el estado de memoria de cada tarjeta. La API proporciona también los intervalos que muestra la interfaz. Los plazos de un día o más cuentan días de estudio, que empiezan a las 4:00 de la zona horaria de la cuenta (la que manda su dispositivo; si no, la de Madrid): lo programado para mañana está disponible desde primera hora. El proyecto integra una librería de FSRS; no implementa un algoritmo propio de repetición espaciada.

## Decisiones técnicas

| Necesidad                                      | Solución y alcance                                                                                                                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Separar contenido y progreso                   | Notas y tarjetas tienen modelos distintos. Editar el contenido no debe eliminar el historial de las tarjetas que se conservan.                                                              |
| Conservar repasos ante reintentos              | Cada acción lleva un identificador; una transacción valida la propiedad, bloquea la tarjeta y persiste revisión y planificación. Deshacer utiliza una instantánea guardada por el servidor. |
| Consultar colecciones sin descargarlas enteras | El explorador pagina en servidor y el repaso solicita bloques. La preparación anticipada limita las tarjetas por mazo y la validez de sus datos.                                            |
| Reutilizar datos en la interfaz                | TanStack Query gestiona consultas e invalidación; Zustand mantiene preferencias y estado de UI.                                                                                             |
| Integrar IA sin publicar credenciales          | El frontend llama a la API; el backend utiliza la clave de Gemini configurada por entorno y aplica tiempos de espera a las llamadas externas.                                               |
| Instalar la app sin una aplicación nativa      | Manifest y service worker permiten distribuir una PWA. Sin conexión se consultan los mazos y notas ya vistos y se puede seguir el repaso empezado. La caché de respuestas de la API del service worker no guarda la sesión y se borra al cerrar sesión o cambiar de cuenta. |
| Crear sin duplicar si se pierde la respuesta   | Mazos, notas y plantillas aceptan una clave `Idempotency-Key`: repetir la petición devuelve lo que ya se creó. |

El acceso usa JWT y la renovación usa cookies HttpOnly limitadas a `/api/auth`. El refresh token rota en cada uso y pertenece a una familia por sesión. Repetir uno ya rotado se distingue por el uso de su sucesor: si nadie lo ha usado, la respuesta se perdió y se emite otro; si ya se usó, hay dos copias y se revoca la familia. Durante 30 segundos se admiten varios sucesores, para dos pestañas o para la PWA de iOS, que puede compartir la cookie con Safari. La sesión caduca a los 30 días sin uso y siempre a los 60. Estas cookies restringen el acceso al token de renovación desde JavaScript; no equivalen a protección completa frente a XSS. El token de acceso se almacena en el navegador. Las comprobaciones de propiedad de recursos están en los servicios y se ejercitan con cuentas distintas en integración.

Cada repaso se apunta en una cola persistente (IndexedDB, separada por cuenta) antes de enviarse, y se borra de ella cuando el servidor lo confirma o lo rechaza para siempre. Sobrevive a recargas y a cerrar la app, y se envía al volver la red o al abrirla, con la hora a la que se respondió y sin duplicados.

## Código y pruebas para explorar

| Área                     | Implementación                                                                                  | Pruebas representativas                                                                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Planificación            | [FsrsSchedulerService](../backend/src/main/java/com/loopdeck/service/FsrsSchedulerService.java) | [Intervalos, estado e intervalos personalizados](../backend/src/test/java/com/loopdeck/service/FsrsSchedulerServiceTest.java)                         |
| Historial y concurrencia | [StudyReviewService](../backend/src/main/java/com/loopdeck/service/StudyReviewService.java)     | [Reintentos, deshacer, concurrencia y aislamiento entre cuentas](../backend/src/test/java/com/loopdeck/service/ReviewPersistenceIntegrationTest.java) |
| Integridad del material  | [NoteImportService](../backend/src/main/java/com/loopdeck/service/NoteImportService.java)       | [Importaciones, cloze, paginación y propiedad de mazos](../backend/src/test/java/com/loopdeck/service/DataIntegrityIntegrationTest.java)              |
| Sesión de estudio        | [useStudySession](../frontend/src/hooks/useStudySession.ts)                                     | [Estado de la sesión y fallos de guardado](../frontend/src/hooks/useStudySession.test.tsx)                                                            |
| Interfaz responsive      | [Páginas y componentes](../frontend/src/pages)                                                  | [Flujos de navegador, teclado y tamaños de pantalla](../frontend/e2e/paper-interface.spec.ts)                                                         |

Los tests de integración usan PostgreSQL con Testcontainers. Los tests de interfaz con respuestas simuladas verifican interacciones y estados; una llamada a una ruta que la prueba no ha previsto la hace fallar. [Otros](../frontend/e2e/imagen) recorren la imagen de producción con su base de datos: registro, repaso, uso sin conexión y respuestas perdidas. Los comandos están en [CONTRIBUTING](../CONTRIBUTING.md#verificación-según-el-cambio).

## Construcción y entrega

El [Dockerfile de la raíz](../Dockerfile) compila el frontend, lo incorpora a los recursos estáticos de Spring Boot y genera una imagen con Java 21, ajustada a 512 MB. La base PostgreSQL se ejecuta por separado. Flyway aplica las migraciones y Hibernate valida el esquema al arrancar.

[GitHub Actions](../.github/workflows/build.yml) selecciona las comprobaciones según las rutas modificadas: backend, frontend y/o imagen Docker. La suite frontend incluye `npm audit` de dependencias de producción, lint con reglas de accesibilidad, knip, tests con umbrales de cobertura, build y Playwright; el backend, ArchUnit y una puerta de cobertura de JaCoCo. La imagen se construye, se levanta con PostgreSQL y se recorre con un navegador cuando cambia algo que va dentro de ella. El trabajo `ci-ok` resume el resultado y es el que se exige para fusionar. CodeQL analiza Java y TypeScript, y Dependabot propone actualizaciones semanales. Los cambios exclusivamente documentales no reconstruyen la aplicación. Este workflow valida el repositorio; no contiene un paso de despliegue a producción. Comprobar la salud, volver atrás, las variables de entorno y las copias están en [Operación](operacion.md).

La app de Android de Google Play es una Trusted Web Activity que abre esta misma web; su configuración, el acceso nativo con Google y los materiales de la ficha están en [`android/`](../android/README.md) y se compila a mano con Bubblewrap.
