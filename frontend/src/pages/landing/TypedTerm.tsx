import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from './motion';

const TERM = 'Mitocondria';
const WORDS = 'Orgánulo que produce la energía de la célula (ATP).'.split(' ');

/** Paso 1: el término se escribe letra a letra y la IA rellena la definición palabra a palabra. */
export default function TypedTerm() {
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const [letters, setLetters] = useState(0);
  const [words, setWords] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (reduced || typeof IntersectionObserver === 'undefined') {
      setLetters(TERM.length);
      setWords(WORDS.length);
      return;
    }
    const timers: number[] = [];
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        for (let i = 1; i <= TERM.length; i++)
          timers.push(window.setTimeout(() => setLetters(i), i * 95));
        const after = TERM.length * 95 + 450;
        for (let j = 1; j <= WORDS.length; j++)
          timers.push(window.setTimeout(() => setWords(j), after + j * 110));
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      timers.forEach(clearTimeout);
    };
  }, [reduced]);

  return (
    <div ref={box} className="ld-mini" aria-label={`${TERM}: ${WORDS.join(' ')}`} role="img">
      <p className="ld-mini__label">Término</p>
      <div className="ld-field">
        {TERM.slice(0, letters)}
        {letters < TERM.length && <span className="ld-caret" />}
      </div>
      <p className="ld-mini__label">La IA propone</p>
      <p className="ld-mini__ia">{WORDS.slice(0, words).join(' ')}</p>
    </div>
  );
}
