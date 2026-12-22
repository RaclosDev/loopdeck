import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { PRIVACY_PATH } from '../lib/authRedirect';
import { usePageMeta, useScrollToSection } from '../utils/pageMeta';
import PublicFooter from './landing/PublicFooter';
import PublicHeader from './landing/PublicHeader';
import './landing/family.css';
import './landing.css';

const CONTACT = 'raclosdev@gmail.com';
const UPDATED = '22 de diciembre de 2026';

/**
 * Política de privacidad, pública con o sin sesión: la enlazan el pie de la web, el acceso de la
 * app de Android y la ficha de Google Play. Si cambia lo que se guarda o con quién se comparte
 * (`docs/arquitectura.md`, `android/store/`), hay que cambiarla también aquí.
 */
export default function PrivacyPage() {
  const { token } = useAuth();
  useScrollToSection();
  usePageMeta({
    description:
      'Qué datos guarda LoopDeck, para qué los usa, con quién los comparte y cómo descargarlos o borrar tu cuenta.',
    path: PRIVACY_PATH,
  });

  return (
    <div className="landing-page ld-page fam">
      {/* «Volver» va a la portada o, con sesión, a la app (las dos en «/»). */}
      <PublicHeader auth />
      <main className="fam-container fam-privacy">
        <article className="fam-card fam-privacy__card" aria-labelledby="privacy-title">
          <h1 id="privacy-title" className="fam-card__title">
            Política de privacidad
          </h1>
          <p className="fam-privacy__updated">Última actualización: {UPDATED}</p>

          <p>
            LoopDeck es una app de estudio con tarjetas y repaso espaciado, disponible en{' '}
            <a href="https://loopdeck.raclos.es">loopdeck.raclos.es</a> y como app de Android en
            Google Play. Es un proyecto personal de Carlos Sanz Tomero, responsable del tratamiento.
            Para cualquier cuestión sobre tus datos escribe a{' '}
            <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
          </p>

          <h2>Qué datos guardamos</h2>
          <ul>
            <li>
              <strong>Cuenta:</strong> tu nombre, tu correo y, si creas una contraseña, su huella
              cifrada (nunca la contraseña). Si entras con Google, el identificador de tu cuenta de
              Google. Si usas huella o llave de acceso, su clave pública, el nombre que le pongas y
              cuándo la creaste y la usaste; la huella no sale de tu dispositivo.
            </li>
            <li>
              <strong>Lo que estudias:</strong> mazos, notas, tarjetas, etiquetas, las fotos que
              añadas desde tu galería (se reducen en tu dispositivo y se guardan con la tarjeta),
              los enlaces a imágenes de internet, los apuntes DOCX que subas y el historial de tus
              repasos (cuándo y cómo respondiste) para calcular el siguiente.
            </li>
            <li>
              <strong>Zona horaria:</strong> la de tu dispositivo (por ejemplo, «Europe/Madrid»),
              para saber cuándo empieza tu día de estudio. No es tu ubicación.
            </li>
            <li>
              <strong>Sesión:</strong> una cookie de sesión segura, imprescindible para no pedirte
              la contraseña cada vez.
            </li>
            <li>
              <strong>En tu dispositivo:</strong> el token de acceso, tus preferencias (tema, color,
              ajustes de estudio), una copia de tus mazos y notas para consultarlos sin conexión,
              los repasos que aún no se han podido enviar y el borrador de la tarjeta que estés
              escribiendo.
            </li>
            <li>
              <strong>App de Android:</strong> la versión de la app con la que abres tu cuenta y
              cuándo, para saber si está al día.
            </li>
            <li>
              <strong>Uso de la IA:</strong> cuánto la usa tu cuenta cada día, para aplicar los
              límites. Es solo un número: no guardamos lo que preguntas ni lo que responde, salvo
              las tarjetas que decidas crear con ello y las respuestas que denuncies.
            </li>
            <li>
              <strong>Denuncias de la IA:</strong> si denuncias una respuesta del tutor, guardamos
              esa respuesta y el motivo que escribas, junto a tu cuenta, para revisarla.
            </li>
            <li>
              <strong>Claves de petición:</strong> un código aleatorio por cada mazo, tarjeta o
              plantilla que creas, para no duplicarlo si se corta la conexión y se repite el envío.
            </li>
            <li>
              <strong>Datos técnicos:</strong> la dirección IP se usa al momento para limitar
              intentos de acceso y peticiones, y no se guarda con tu cuenta. El servidor registra
              las peticiones lentas o con error (tipo de petición, resultado y duración), y el uso
              de las llaves de acceso con el identificador interno de tu cuenta, sin el contenido de
              tus tarjetas. Render y Cloudflare, que alojan y protegen la web, llevan además sus
              propios registros de conexiones.
            </li>
            <li>
              <strong>Velocidad de carga:</strong> cuánto tarda en cargar cada pantalla, sin
              asociarlo a tu cuenta: el tipo de pantalla, si es móvil u ordenador, el tipo de
              conexión y si la app está instalada. Solo conservamos recuentos por día.
            </li>
            <li>
              <strong>Errores de la app:</strong> si algo falla en tu navegador, nos llega el
              mensaje técnico del error, el tipo de pantalla, la versión y si es móvil u ordenador.
              Va sin tu cuenta, y antes de enviarlo se quitan los textos entre comillas, los correos
              y las direcciones para que no lleve contenido tuyo.
            </li>
          </ul>
          <p>
            No hay publicidad, ni analítica de terceros, ni se venden o ceden tus datos. Solo se
            usan para darte el servicio: guardar tu material, programar tus repasos y mantener tu
            sesión.
          </p>

          <h2>Por qué podemos usarlos</h2>
          <ul>
            <li>
              <strong>Para prestarte el servicio que pides</strong> al crear tu cuenta (contrato):
              la cuenta, lo que estudias, la sesión y las funciones de IA cuando las usas.
            </li>
            <li>
              <strong>Por interés legítimo</strong> en que la app funcione y sea segura: los límites
              de uso, los registros técnicos, los errores, la velocidad de carga, las denuncias y
              las copias de seguridad.
            </li>
          </ul>

          <h2>Con quién se comparten</h2>
          <ul>
            <li>
              <strong>Google:</strong> la pantalla de acceso carga su botón «Continuar con Google»,
              así que Google recibe tu dirección IP al abrirla. Si entras con él, confirma tu
              identidad y nos da tu nombre y tu correo. Si usas las funciones de IA (definiciones,
              tarjetas generadas o el tutor), el texto de tu petición y del mazo que la acompaña se
              envía a Google Gemini para generar la respuesta.
            </li>
            <li>
              <strong>Resend:</strong> envía el correo para recuperar la contraseña cuando lo pides.
            </li>
            <li>
              <strong>Wikipedia y Wikimedia Commons:</strong> al buscar una definición o una imagen,
              tu dispositivo les consulta el término directamente. Las imágenes de internet que
              pongas en una tarjeta también se cargan desde la web donde están.
            </li>
            <li>
              <strong>Alojamiento:</strong> Render ejecuta el servidor, Neon guarda la base de datos
              y Cloudflare protege y distribuye la web. Tratan los datos solo para prestar ese
              servicio.
            </li>
          </ul>
          <p>Las conexiones van cifradas (HTTPS).</p>

          <h2>Cuánto tiempo</h2>
          <p>
            Tu cuenta y lo que estudias, mientras tengas la cuenta. Al borrarla se eliminan al
            momento de la base de datos tus mazos, tarjetas, fotos, historial, apuntes, llaves de
            acceso y sesiones. Lo demás caduca solo:
          </p>
          <ul>
            <li>Las sesiones, a los 30 días sin usar la app y siempre a los 60.</li>
            <li>El uso diario de la IA y las claves de petición, a los 30 días.</li>
            <li>Los recuentos de velocidad de carga y las denuncias de la IA, a los 180 días.</li>
          </ul>
          <p>
            Para poder recuperar los datos si algo falla, puede haber copias de seguridad. Lo que
            borras puede seguir en ellas hasta 30 días, sin que lo usemos para nada más. Si hubiera
            que restaurar una, volveríamos a borrar las cuentas eliminadas que podamos identificar.
          </p>

          <h2 id="borrar-cuenta">Tus derechos</h2>
          <p>
            Desde <strong>Configuración</strong> puedes descargar tus datos en un archivo: tu
            cuenta, mazos, notas con sus fotos, tarjetas, historial de repasos, los apuntes DOCX
            completos y la lista de tus llaves de acceso. También puedes borrar tu cuenta con todo
            su contenido, en la web y en la app, o pedir acceso, rectificación, supresión,
            portabilidad u oposición escribiendo a <a href={`mailto:${CONTACT}`}>{CONTACT}</a>; si
            no puedes entrar en tu cuenta, escribe desde su correo y la borraremos. Si crees que no
            se han atendido tus derechos, puedes reclamar ante la Agencia Española de Protección de
            Datos (aepd.es).
          </p>

          <h2>Menores</h2>
          <p>LoopDeck no está dirigida a menores de 14 años.</p>

          <h2>Cambios</h2>
          <p>
            Si esta política cambia, se actualizará en esta página con su fecha. Si el cambio es
            importante, te lo diremos en la app.
          </p>

          {!token && (
            <p className="fam-privacy__back">
              <Link className="fam-link" to="/">
                ← Volver
              </Link>
            </p>
          )}
        </article>
      </main>
      <PublicFooter />
    </div>
  );
}
