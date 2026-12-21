import { Link } from 'react-router-dom';
import { AUTH_PATHS } from '../lib/authRedirect';
import { useAuthLinkState } from './landing/authOverlay';
import CardWall from './landing/CardWall';
import LiveDemo from './landing/LiveDemo';
import PublicFooter from './landing/PublicFooter';
import PublicHeader from './landing/PublicHeader';
import RateDemo from './landing/RateDemo';
import Reveal from './landing/Reveal';
import ReviewTrip from './landing/ReviewTrip';
import ScrollArrow from './landing/ScrollArrow';
import TypedTerm from './landing/TypedTerm';
import { motionStyle } from './landing/motion';
import { usePageMeta } from '../utils/pageMeta';
import './landing/family.css';
import './landing.css';
import './landing-muro.css';

/*
 * Portada pública: lo que ve quien llega sin sesión. Un muro de tarjetas de ejemplo detrás del
 * titular y, debajo, la tarjeta explicada, los cuatro botones del repaso, el viaje de una tarjeta
 * de repaso en repaso, los tres pasos y los modos de estudio con la demo de verdad.
 */

const NOTES_LEFT = [
  ['Lo escribes tú', 'Una palabra, una fecha o una pregunta. Lo que tengas en los apuntes.'],
  ['Y una foto, si quieres', 'La IA te sugiere una para el frente; tú decides si se queda.'],
];
const NOTES_RIGHT = [
  ['La IA te propone la definición', 'La aceptas, la cambias o la escribes a tu manera.'],
  ['Tú dices qué tal', 'Y el algoritmo FSRS calcula cuándo vuelve a salir esa tarjeta.'],
];
const BIG_TILES = [
  ['Olvidada', 'en 10 min'],
  ['Difícil', 'en 2 días'],
  ['Bien', 'en 8 días'],
  ['Fácil', 'en 3 sem.'],
];
const MINI_TILES = [
  ['Olvidada', '1m'],
  ['Difícil', '6m'],
  ['Bien', '10m'],
  ['Fácil', '4d'],
];
const WEEK = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const METHODS = [
  ['Repaso espaciado', 'Las tarjetas que tocan hoy, en el orden que más te ayuda a retenerlas.'],
  ['Guía de estudio', 'Lee las preguntas y sus respuestas antes de ponerte a prueba.'],
  ['Modo paseo', 'Recorre las tarjetas a tu ritmo, sin calificaciones.'],
  ['Test de opciones', 'Elige la respuesta correcta entre cuatro.'],
  ['Test por bloques', 'Divide el temario en grupos y avanza paso a paso.'],
  ['Tutor IA', 'Pregunta sobre el temario y resuelve tus dudas.'],
];

function Notes({ items, side }: { items: string[][]; side: 'l' | 'r' }) {
  return (
    <ul className={`ld-anat__notes ld-anat__notes--${side}`}>
      {items.map(([title, text]) => (
        <li key={title}>
          <strong>{title}</strong>
          <span>{text}</span>
        </li>
      ))}
    </ul>
  );
}

function Tiles({ items, mini = false }: { items: string[][]; mini?: boolean }) {
  return (
    <div className={`ld-tiles${mini ? ' ld-tiles--mini' : ''}`} aria-hidden="true">
      {items.map(([label, when]) => (
        <span key={label} className="ld-tile">
          <span className="ld-tile__label">{label}</span>
          <span className="ld-tile__when">{when}</span>
        </span>
      ))}
    </div>
  );
}

export default function LandingPage() {
  // Los enlaces al acceso lo abren encima de la portada, que sigue montada debajo.
  const authState = useAuthLinkState();
  usePageMeta({
    title: 'LoopDeck · Tarjetas de estudio con repetición espaciada, gratis',
    path: '/',
  });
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
        <p className="ld-hero__note">Mazos, tarjetas y repasos de ejemplo</p>
      </section>
      <ScrollArrow sections=".ld-muro main > section" />

      <main className="fam-container">
        <section id="como-funciona" className="ld-sec" aria-labelledby="anat-title">
          <p className="ld-eyebrow">Anatomía de una tarjeta</p>
          <h2 id="anat-title" className="fam-h2">
            Una tarjeta, explicada.
          </h2>
          <div className="ld-anat">
            <Notes items={NOTES_LEFT} side="l" />
            <Reveal className="ld-anat__card" style={motionStyle({ '--from-y': '32px' })}>
              <article className="ld-rc">
                <header>
                  <span>Biología · La célula</span>
                  <b>Revisión</b>
                </header>
                <div className="ld-anat__photo" aria-hidden="true">
                  <svg viewBox="0 0 160 128">
                    <rect width="160" height="128" fill="#cfe3c0" />
                    <circle cx="128" cy="28" r="14" fill="#f6c945" />
                    <path
                      d="M26 108 C 40 46, 92 30, 126 44 C 106 84, 72 108, 26 108 Z"
                      fill="#3f8f4e"
                    />
                    <path
                      d="M30 106 C 60 84, 88 64, 122 46"
                      stroke="#245f33"
                      strokeWidth="2.6"
                      fill="none"
                    />
                  </svg>
                </div>
                <h3>Fotosíntesis</h3>
                <p>
                  Proceso por el que las plantas usan la luz para convertir agua y CO₂ en glucosa y
                  oxígeno.
                </p>
              </article>
              <Tiles items={BIG_TILES} />
            </Reveal>
            <Notes items={NOTES_RIGHT} side="r" />
          </div>
        </section>

        <section id="pruebalo" className="ld-sec ld-rate" aria-labelledby="rate-title">
          <div>
            <p className="ld-eyebrow">Pruébalo aquí</p>
            <h2 id="rate-title" className="fam-h2">
              Tú dices
              <br />
              cómo te ha ido.
            </h2>
            <p className="ld-lead">
              Cada botón manda la tarjeta a otra fecha. Si fallas, vuelve en un minuto. Si te sale
              sola, en días.
            </p>
          </div>
          <Reveal style={motionStyle({ '--from-y': '32px' })}>
            <RateDemo />
          </Reveal>
        </section>

        <section className="ld-sec" aria-labelledby="trip-title">
          <p className="ld-eyebrow">Cada repaso, más lejos</p>
          <h2 id="trip-title" className="fam-h2">
            Fallas: vuelve hoy.
            <br />
            Aciertas: se aleja.
          </h2>
          <p className="ld-lead">
            Sigue a una sola tarjeta. Cada vez que la aciertas salta más lejos; el día que la fallas
            vuelve al principio y remonta deprisa.
          </p>
          <ReviewTrip />
        </section>

        <section className="ld-sec" aria-labelledby="steps-title">
          <p className="ld-eyebrow">Tres pasos</p>
          <h2 id="steps-title" className="fam-h2">
            Cada día, el mismo gesto.
          </h2>
          <Reveal as="ol" group className="ld-steps3">
            <li className="ld-reveal" style={motionStyle({ '--i': 0, '--step': '100ms' })}>
              <span className="ld-steps3__n">01</span>
              <h3>Escribe el término</h3>
              <p>Pon la palabra o la pregunta. La IA te propone la definición y una foto.</p>
              <TypedTerm />
            </li>
            <li className="ld-reveal" style={motionStyle({ '--i': 1, '--step': '100ms' })}>
              <span className="ld-steps3__n">02</span>
              <h3>Dale la vuelta</h3>
              <p>Intenta recordarla, gira la tarjeta y di qué tal te ha ido.</p>
              <div className="ld-mini">
                <p className="ld-mini__label">Respuesta</p>
                <div className="ld-rc ld-mini__card">
                  <h4>Mitocondria</h4>
                  <p>Orgánulo que produce la energía de la célula (ATP).</p>
                </div>
                <Tiles items={MINI_TILES} mini />
              </div>
            </li>
            <li className="ld-reveal" style={motionStyle({ '--i': 2, '--step': '100ms' })}>
              <span className="ld-steps3__n">03</span>
              <h3>Vuelve cuando toca</h3>
              <p>Lo que fallas vuelve pronto; lo que sabes, cada vez más tarde.</p>
              <div className="ld-mini">
                <p className="ld-mini__label">Próximo repaso</p>
                <div className="ld-week" aria-hidden="true">
                  {WEEK.map((d, i) => (
                    <span key={d} className={i === 0 ? 'is-today' : i === 4 ? 'is-due' : undefined}>
                      {d}
                    </span>
                  ))}
                </div>
                <p className="ld-mini__when">
                  Hoy has dicho «Bien»: vuelve el viernes. Tú solo abres el mazo.
                </p>
              </div>
            </li>
          </Reveal>
        </section>

        <section id="metodos" className="ld-sec" aria-labelledby="methods-title">
          <p className="ld-eyebrow">Cuando la tarjeta no basta</p>
          <h2 id="methods-title" className="fam-h2">
            El mismo mazo,
            <br />
            seis maneras de estudiarlo.
          </h2>
          <div className="ld-modes">
            <Reveal as="dl" group className="ld-modes__list">
              {METHODS.map(([name, text], i) => (
                <div
                  key={name}
                  className="ld-reveal"
                  style={motionStyle({ '--i': i, '--step': '60ms' })}
                >
                  <dt>{name}</dt>
                  <dd>{text}</dd>
                </div>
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
            <p className="ld-lead">
              Crea tu cuenta gratis, pega tu lista de términos y empieza hoy con cinco minutos.
            </p>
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
