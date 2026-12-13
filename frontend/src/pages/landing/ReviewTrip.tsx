import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from './motion';

// Una sola tarjeta, de repaso en repaso: acierta y salta más lejos; falla y vuelve al principio.
const X_DESKTOP = [4, 14, 26, 40, 56, 75, 96];
const X_MOBILE = [7, 21, 35, 49, 63, 78, 93];
const STOPS = [
  { long: 'Hoy', short: 'Hoy', note: 'La creas' },
  { long: '10 min', short: '10m', note: 'Primer repaso' },
  { long: '1 día', short: '1d', note: 'Aún fresca' },
  { long: '3 días', short: '3d', note: 'Empieza a costar' },
  { long: '8 días', short: '8d', note: 'La recuerdas' },
  { long: '3 sem.', short: '3sem', note: 'Ya es tuya' },
  { long: '2 meses', short: '2mes', note: 'Un vistazo' },
];
const STEPS = [
  { to: 1, says: 'Bien', back: 'en 10 minutos' },
  { to: 2, says: 'Bien', back: 'mañana' },
  { to: 3, says: 'Bien', back: 'en 3 días' },
  { to: 4, says: 'Bien', back: 'en 8 días' },
  { to: 1, says: 'Olvidada', back: 'en 10 minutos' },
  { to: 3, says: 'Bien', back: 'en 3 días' },
  { to: 5, says: 'Bien', back: 'en 3 semanas' },
  { to: 6, says: 'Fácil', back: 'en 2 meses' },
];
const NS = 'http://www.w3.org/2000/svg';
const START = 'Tarjeta nueva: hoy la ves por primera vez.';
const END = 'Ya es tuya: no vuelve hasta dentro de 2 meses.';

type Say = { text: string; says?: string; back?: string };

export default function ReviewTrip() {
  const reduced = useReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const token = useRef<HTMLDivElement>(null);
  const [mobile, setMobile] = useState(false);
  const [reached, setReached] = useState<number[]>([0]);
  const [chip, setChip] = useState<string | null>(null);
  const [say, setSay] = useState<Say>({ text: START });
  const play = useRef<() => void>(() => {});

  useEffect(() => {
    const el = stage.current;
    const arcs = svg.current;
    const tok = token.current;
    if (!el || !arcs || !tok) return;
    let turn = 0;
    let W = 0;
    let H = 0;
    let base = 0;
    let k = 1;
    let X = X_DESKTOP;

    const measure = () => {
      W = el.clientWidth;
      H = el.clientHeight;
      base = parseFloat(getComputedStyle(el).getPropertyValue('--base')) || 216;
      k = H / 330;
      const small = W < 600;
      X = small ? X_MOBILE : X_DESKTOP;
      setMobile(small);
      arcs.setAttribute('viewBox', `0 0 1000 ${H}`);
    };
    const height = (from: number, to: number) =>
      (to > from ? 30 + (X[to]! - X[from]!) * 2.5 : 0) * k;
    const place = (x: number, y: number) => {
      const margin = tok.offsetWidth / 2 - 14;
      const px = Math.max(margin, Math.min(W - margin, (x * W) / 100));
      tok.style.left = `${px}px`;
      tok.style.top = `${base - y}px`;
    };
    // El arco se dibuja hasta donde va la tarjeta: es el tramo de la curva, no un trazo discontinuo.
    const segment = (p: SVGPathElement, q: number[], e: number) => {
      const [x0, xm, cy, x1] = q as [number, number, number, number];
      const ax = x0 + (xm - x0) * e;
      const ay = base + (cy - base) * e;
      const bx = x0 + (x1 - x0) * e;
      const by = base + 2 * (cy - base) * e * (1 - e);
      p.setAttribute(
        'd',
        `M${x0} ${base} Q ${ax.toFixed(2)} ${ay.toFixed(2)} ${bx.toFixed(2)} ${by.toFixed(2)}`,
      );
    };
    const arc = (from: number, to: number) => {
      const p = document.createElementNS(NS, 'path');
      const x0 = X[from]! * 10;
      const x1 = X[to]! * 10;
      const cy = to > from ? base - 2 * height(from, to) : base + 2 * 22 * k;
      const q = [x0, (x0 + x1) / 2, cy, x1];
      if (to < from) p.setAttribute('class', 'is-back');
      arcs.appendChild(p);
      segment(p, q, to < from ? 1 : 0);
      return { p, q };
    };
    const reset = () => {
      arcs.replaceChildren();
      measure();
      setReached([0]);
      setChip(null);
      setSay({ text: START });
      place(X[0]!, 0);
    };
    const finish = () => {
      turn++;
      reset();
      let from = 0;
      const all = [0];
      for (const s of STEPS) {
        const { p, q } = arc(from, s.to);
        segment(p, q, 1);
        all.push(s.to);
        from = s.to;
      }
      place(X[from]!, 0);
      setReached(all);
      setChip('Fácil');
      setSay({ text: END });
    };
    const wait = (ms: number, t: number) =>
      new Promise<boolean>((ok) => setTimeout(() => ok(t === turn), ms));
    const jump = (from: number, to: number, t: number) =>
      new Promise<boolean>((ok) => {
        const { p, q } = arc(from, to);
        const h = height(from, to);
        const dur = to > from ? 660 + (X[to]! - X[from]!) * 9 : 640;
        const t0 = performance.now();
        const frame = (now: number) => {
          if (t !== turn) return ok(false);
          const u = Math.min(1, (now - t0) / dur);
          const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
          place(X[from]! + (X[to]! - X[from]!) * e, 4 * h * e * (1 - e));
          if (to > from) segment(p, q, e);
          if (u < 1) requestAnimationFrame(frame);
          else ok(true);
        };
        requestAnimationFrame(frame);
      });
    const run = async () => {
      const t = ++turn;
      reset();
      if (!(await wait(900, t))) return;
      let from = 0;
      for (let i = 0; i < STEPS.length; i++) {
        const s = STEPS[i]!;
        setChip(s.says);
        setSay({ text: '', says: s.says, back: s.back });
        if (!(await wait(430, t))) return;
        if (!(await jump(from, s.to, t))) return;
        setReached((r) => [...r, s.to]);
        from = s.to;
        if (!(await wait(i === 4 ? 850 : 470, t))) return;
      }
      setSay({ text: END });
    };

    play.current = reduced ? finish : () => void run();
    let width = window.innerWidth;
    let timer = 0;
    const onResize = () => {
      if (window.innerWidth === width) return;
      width = window.innerWidth;
      clearTimeout(timer);
      timer = window.setTimeout(finish, 150);
    };
    window.addEventListener('resize', onResize);

    reset();
    let io: IntersectionObserver | undefined;
    if (reduced || typeof IntersectionObserver === 'undefined') finish();
    else {
      io = new IntersectionObserver(
        ([entry]) => {
          if (!entry?.isIntersecting) return;
          io?.disconnect();
          void run();
        },
        { threshold: 0.45 },
      );
      io.observe(el);
    }
    return () => {
      turn++;
      io?.disconnect();
      clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, [reduced]);

  const x = mobile ? X_MOBILE : X_DESKTOP;
  return (
    <div className="ld-trip">
      <div ref={stage} className="ld-trip__stage">
        <svg ref={svg} className="ld-trip__arcs" preserveAspectRatio="none" aria-hidden="true" />
        <div className="ld-trip__base" />
        <ol className="ld-trip__stops" aria-label="Repasos de una tarjeta que vas acertando">
          {STOPS.map((s, i) => (
            <li
              key={s.long}
              className={reached.includes(i) ? 'is-on' : undefined}
              style={{ ['--x' as string]: `${x[i]}%` }}
            >
              <b>{mobile ? s.short : s.long}</b>
              <span>{s.note}</span>
            </li>
          ))}
        </ol>
        <div ref={token} className="ld-trip__token" aria-hidden="true">
          <span className={`ld-trip__says${chip ? ' is-on' : ''}`}>{chip}</span>
          <div className="ld-rc">Mitocondria</div>
        </div>
      </div>
      <div className="ld-trip__foot">
        <p className="ld-trip__say" aria-live="polite">
          {say.says ? (
            <>
              Dices <b>«{say.says}»</b> y vuelve <strong>{say.back}</strong>
            </>
          ) : (
            say.text
          )}
        </p>
        <button type="button" className="fam-btn" onClick={() => play.current()}>
          Verlo otra vez
        </button>
      </div>
      <ul className="ld-trip__legend">
        <li>
          <i />
          Aciertas: salta más lejos
        </li>
        <li className="is-back">
          <i />
          Fallas: vuelve al principio
        </li>
        <li>Ejemplo orientativo. FSRS ajusta cada salto a tu memoria.</li>
      </ul>
    </div>
  );
}
