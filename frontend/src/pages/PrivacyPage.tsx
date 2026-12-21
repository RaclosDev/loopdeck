import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { PRIVACY_PATH } from '../lib/authRedirect';
import { usePageMeta, useScrollToSection } from '../utils/pageMeta';
import PublicFooter from './landing/PublicFooter';
import PublicHeader from './landing/PublicHeader';
import './landing/family.css';
import './landing.css';

const CONTACT = 'raclosdev@gmail.com';
const UPDATED = '14 de diciembre de 2026';

/**
 * Política de privacidad, pública con o sin sesión: la enlazan el pie de la web, el acceso de la
 * app de Android y la ficha de Google Play. Si cambia lo que se guarda o con quién se comparte
 * (`docs/arquitectura.md`, `android/store/`), hay que cambiarla también aquí.
 */
export default function PrivacyPage() {
  const { token } = useAuth();
  useScrollToSection();
  usePageMeta({
    title: 'Política de privacidad · LoopDeck',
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
              Google. Si usas huella o llave de acceso, su clave pública.
            </li>
            <li>
              <strong>Lo que estudias:</strong> mazos, notas, tarjetas, etiquetas, enlaces a
              imágenes, los apuntes DOCX que subas y el historial de tus repasos (cuándo y cómo
              respondiste) para calcular el siguiente.
            </li>
            <li>
              <strong>Sesión:</strong> una cookie de sesión segura y, en tu dispositivo, el token de
              acceso y tus preferencias (tema, color, ajustes de estudio).
            </li>
            <li>
              <strong>App de Android:</strong> la versión de la app con la que abres tu cuenta y
              cuándo, para saber si está al día.
            </li>
            <li>
              <strong>Datos técnicos:</strong> la dirección IP se usa al momento para limitar
              intentos de acceso y peticiones a la IA, y no se guarda con tu cuenta. El servidor
              registra datos técnicos de las peticiones (ruta, resultado y duración) sin el
              contenido de tus tarjetas. También anota cuánto tarda en cargar cada pantalla, sin
              asociarlo a tu cuenta: el tipo de pantalla, si es móvil u ordenador y el tipo de
              conexión.
            </li>
          </ul>
          <p>
            No hay publicidad, ni analítica de terceros, ni se venden o ceden tus datos. Solo se
            usan para darte el servicio: guardar tu material, programar tus repasos y mantener tu
            sesión.
          </p>

          <h2>Con quién se comparten</h2>
          <ul>
            <li>
              <strong>Google:</strong> si entras con Google, para confirmar tu identidad. Si usas
              las funciones de IA (definiciones, tarjetas generadas o el tutor), el texto de tu
              petición y del mazo que la acompaña se envía a Google Gemini para generar la
              respuesta.
            </li>
            <li>
              <strong>Resend:</strong> envía el correo para recuperar la contraseña cuando lo pides.
            </li>
            <li>
              <strong>Wikipedia y Wikimedia Commons:</strong> al buscar una definición o una imagen,
              tu dispositivo les consulta el término directamente.
            </li>
            <li>
              <strong>Alojamiento y base de datos:</strong> los proveedores donde se ejecuta el
              servidor y se guarda la base de datos (PostgreSQL), que solo la custodian.
            </li>
          </ul>
          <p>Las conexiones van cifradas (HTTPS).</p>

          <h2>Cuánto tiempo</h2>
          <p>
            Mientras tengas la cuenta. Las sesiones caducan solas si no usas la app. Al borrar la
            cuenta se eliminan al momento tus mazos, tarjetas, historial, apuntes y sesiones.
          </p>

          <h2 id="borrar-cuenta">Tus derechos</h2>
          <p>
            Desde <strong>Configuración</strong> puedes descargar todos tus datos en un archivo y
            borrar tu cuenta con todo su contenido, en la web y en la app. También puedes pedir
            acceso, rectificación, supresión, portabilidad u oposición escribiendo a{' '}
            <a href={`mailto:${CONTACT}`}>{CONTACT}</a>; si no puedes entrar en tu cuenta, escribe
            desde su correo y la borraremos. Si crees que no se han atendido tus derechos, puedes
            reclamar ante la Agencia Española de Protección de Datos (aepd.es).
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
