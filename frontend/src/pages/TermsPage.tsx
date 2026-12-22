import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { PRIVACY_PATH, TERMS_PATH } from '../lib/authRedirect';
import { usePageMeta, useScrollToSection } from '../utils/pageMeta';
import PublicFooter from './landing/PublicFooter';
import PublicHeader from './landing/PublicHeader';
import './landing/family.css';
import './landing.css';

const CONTACT = 'raclosdev@gmail.com';
const UPDATED = '22 de diciembre de 2026';

/**
 * Condiciones de uso, públicas con o sin sesión: las enlazan el acceso («Al continuar aceptas…»),
 * el pie de la web y Configuración. Misma tarjeta que la política de privacidad.
 */
export default function TermsPage() {
  const { token } = useAuth();
  useScrollToSection();
  usePageMeta({
    description:
      'Condiciones de uso de LoopDeck, la app gratuita de tarjetas de estudio con repetición espaciada.',
    path: TERMS_PATH,
  });

  return (
    <div className="landing-page ld-page fam">
      <PublicHeader auth />
      <main className="fam-container fam-privacy">
        <article className="fam-card fam-privacy__card" aria-labelledby="terms-title">
          <h1 id="terms-title" className="fam-card__title">
            Condiciones de uso
          </h1>
          <p className="fam-privacy__updated">Última actualización: {UPDATED}</p>

          <p>
            Estas condiciones regulan el uso de LoopDeck, la app de estudio con tarjetas y repaso
            espaciado de <a href="https://loopdeck.raclos.es">loopdeck.raclos.es</a> y de Google
            Play. LoopDeck es un proyecto personal de Carlos Sanz Tomero. Al crear una cuenta o
            entrar en ella aceptas estas condiciones; si no estás de acuerdo, no uses la app.
          </p>

          <h2>Tu cuenta</h2>
          <ul>
            <li>Necesitas tener al menos 14 años.</li>
            <li>
              La cuenta es personal. Cuida tu contraseña y tus llaves de acceso: lo que se haga con
              ellas cuenta como hecho por ti.
            </li>
            <li>
              Si crees que alguien ha entrado en tu cuenta, cambia la contraseña, borra las llaves
              de acceso que no reconozcas y escríbenos a <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
              .
            </li>
          </ul>

          <h2>Lo que subes es tuyo</h2>
          <p>
            Tus mazos, notas, tarjetas, fotos y apuntes siguen siendo tuyos. Solo los usamos para
            darte el servicio: guardarlos, mostrártelos, programar tus repasos y, cuando usas una
            función de IA, enviar a Google Gemini el texto necesario para generar la respuesta. Eres
            responsable de tener derecho a usar lo que subes (por ejemplo, apuntes o imágenes de
            otras personas) y de que no sea ilegal.
          </p>

          <h2>Uso aceptable</h2>
          <p>No está permitido:</p>
          <ul>
            <li>Usar LoopDeck para algo ilegal o para guardar o difundir contenido ilícito.</li>
            <li>
              Intentar entrar en cuentas ajenas, saltarse los límites de uso o de la IA, o atacar el
              servicio.
            </li>
            <li>Usar programas automáticos para crear cuentas o hacer peticiones en masa.</li>
          </ul>
          <p>
            Si una cuenta incumple estas normas podemos limitarla o cerrarla. Salvo que haya un
            motivo legal o de seguridad, te avisaremos antes por correo.
          </p>

          <h2>Funciones de IA</h2>
          <p>
            Las definiciones, las tarjetas generadas y las respuestas del tutor las crea una IA y
            pueden contener errores. Revísalas antes de estudiarlas como ciertas. La IA tiene un
            límite diario por cuenta y otro para toda la app: al alcanzarlos, vuelve a estar
            disponible al día siguiente.
          </p>

          <h2>Límites de espacio</h2>
          <p>
            Para que el servicio aguante para todos, cada cuenta tiene un máximo de mazos, de notas
            y de espacio para fotos y apuntes. Estudiar de forma normal no los alcanza. Si llegas a
            uno, conservas lo que tienes y la app te dice qué puedes borrar para seguir añadiendo.
          </p>

          <h2>El servicio</h2>
          <p>
            LoopDeck se ofrece tal cual. Intentamos que funcione siempre y que no se pierda nada,
            pero no podemos garantizar que no haya cortes o fallos. Descarga de vez en cuando una
            copia de tus datos desde <strong>Configuración</strong>. Podemos cambiar o retirar
            funciones; si el servicio fuera a cerrar, avisaríamos con tiempo para que descargues tus
            datos.
          </p>
          <p>
            En la medida en que la ley lo permita, no respondemos de daños indirectos derivados del
            uso de la app. Nada de esto limita los derechos que te reconoce la ley como consumidor.
          </p>

          <h2>Darte de baja</h2>
          <p>
            Puedes borrar tu cuenta cuando quieras desde <strong>Configuración</strong>, con todo su
            contenido. Cómo tratamos tus datos lo explica la{' '}
            <Link to={PRIVACY_PATH}>política de privacidad</Link>.
          </p>

          <h2>Cambios y ley aplicable</h2>
          <p>
            Si estas condiciones cambian, se actualizarán en esta página con su fecha; si el cambio
            es importante, te lo diremos en la app. Se rigen por la ley española. Para cualquier
            duda, escribe a <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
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
