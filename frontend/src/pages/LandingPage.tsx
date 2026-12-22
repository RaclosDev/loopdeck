import { Link } from 'react-router-dom';
import { AUTH_PATHS } from '../lib/authRedirect';
import { useAuthLinkState } from './landing/authOverlay';
import CardWall from './landing/CardWall';
import LiveDemo from './landing/LiveDemo';
import PublicFooter from './landing/PublicFooter';
import PublicHeader from './landing/PublicHeader';
import RateDemo from './landing/RateDemo';
import Reveal from './landing/Reveal';
import ScrollArrow from './landing/ScrollArrow';
import { motionStyle } from './landing/motion';
import { usePageMeta } from '../utils/pageMeta';
import './landing/family.css';
import './landing.css';
import './landing-muro.css';

/*
 * Portada pública: lo que ve quien llega sin sesión. Un muro de tarjetas de ejemplo detrás del
 * titular y, debajo, los cuatro botones del repaso y los modos de estudio con la demo de verdad.
 */

const METHODS = ['Repaso', 'Guía', 'Paseo', 'Test', 'Test por bloques', 'Tutor IA'];

export default function LandingPage() {
  // Los enlaces al acceso lo abren encima de la portada, que sigue montada debajo.
  const authState = useAuthLinkState();
  usePageMeta({ path: '/' });
  return (
    <div className="landing-page ld-page ld-muro fam">
      <PublicHeader />

      <section className="ld-hero" aria-labelledby="landing-title">
        <CardWall />
        <div className="ld-hero__copy">
          <h1 id="landing-title" className="fam-h1 ld-hero__title">
            Deja de empollar. <em>Empieza a recordar.</em>
          </h1>
          <p className="fam-lede">
            Cada tarjeta vuelve justo antes de que la olvides. Escribes el término, la IA propone la
            definición y tú solo dices cómo te ha ido.
          </p>
          <div className="fam-cta-row">
            <Link
              className="fam-btn fam-btn--ink fam-btn--lg"
              to={AUTH_PATHS.register}
              state={authState}
            >
              Empezar a estudiar
            </Link>
            <a className="fam-btn fam-btn--lg" href="/demo">
              Probar la demo
            </a>
          </div>
        </div>
      </section>
      <ScrollArrow sections=".ld-muro main > section" />

      <main className="fam-container">
        <section id="pruebalo" className="ld-sec ld-rate" aria-labelledby="rate-title">
          <div>
            <h2 id="rate-title" className="fam-h2">
              Tú dices
              <br />
              cómo te ha ido.
            </h2>
            <p className="ld-lead">
              Lo que fallas vuelve pronto. Lo que sabes, cada vez más tarde.
            </p>
          </div>
          <Reveal style={motionStyle({ '--from-y': '32px' })}>
            <RateDemo />
          </Reveal>
        </section>

        <section id="metodos" className="ld-sec" aria-labelledby="methods-title">
          <h2 id="methods-title" className="fam-h2">
            El mismo mazo,
            <br />
            seis maneras de estudiarlo.
          </h2>
          <div className="ld-modes">
            <Reveal as="ul" group className="ld-modes__list">
              {METHODS.map((name, i) => (
                <li
                  key={name}
                  className="ld-reveal"
                  style={motionStyle({ '--i': i, '--step': '60ms' })}
                >
                  {name}
                </li>
              ))}
            </Reveal>
            <LiveDemo />
          </div>
        </section>

        <Reveal as="section" className="ld-close" aria-labelledby="cta-title">
          <div>
            <h2 id="cta-title" className="fam-h2">
              Lo que hoy fallas,
              <br />
              mañana lo sabes.
            </h2>
          </div>
          <div className="fam-cta-row">
            <Link
              className="fam-btn fam-btn--ink fam-btn--lg"
              to={AUTH_PATHS.register}
              state={authState}
            >
              Crear cuenta gratis
            </Link>
            <Link className="fam-btn fam-btn--lg" to={AUTH_PATHS.login} state={authState}>
              Ya tengo cuenta
            </Link>
          </div>
        </Reveal>
      </main>

      <PublicFooter />
    </div>
  );
}
