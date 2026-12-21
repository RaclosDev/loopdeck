import { Link } from 'react-router-dom';
import { usePageMeta } from '../utils/pageMeta';
import PublicFooter from './landing/PublicFooter';
import PublicHeader from './landing/PublicHeader';
import './landing/family.css';
import './landing.css';

/** Dirección que no existe, con o sin sesión: «Ir al inicio» lleva a la portada o a la app. */
export default function NotFoundPage() {
  usePageMeta({ title: 'Página no encontrada · LoopDeck', noindex: true });
  return (
    <div className="landing-page ld-page fam">
      <PublicHeader auth />
      <main className="fam-container fam-auth">
        <section className="fam-card" aria-labelledby="not-found-title">
          <h1 id="not-found-title" className="fam-card__title">
            Página no encontrada
          </h1>
          <p className="fam-card__sub">
            Esta dirección no existe o ha cambiado. Tus mazos y tarjetas siguen en su sitio.
          </p>
          <Link className="fam-btn fam-btn--ink fam-btn--block" to="/">
            Ir al inicio
          </Link>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
