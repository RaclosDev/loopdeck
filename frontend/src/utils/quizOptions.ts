import { cardHtml } from '../lib/cardHtml';
import { noteSides } from '../lib/noteFields';
import type { StudyNote } from '../types';

export interface QuizOption {
  html: string;
  isCorrect: boolean;
}

const WRONG_OPTIONS = 3;
/** Notas cargadas con las que ya se puede hacer una pregunta con todas sus opciones. */
const MIN_QUIZ_NOTES = WRONG_OPTIONS + 1;

/** Si lo cargado da para una pregunta completa. */
export const hasQuizNotes = (notes: StudyNote[]) =>
  notes.length >= MIN_QUIZ_NOTES && hasDifferentAnswers(notes);

export function shuffleArray<T>(array: T[]): T[] {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const parseHtml = (html: string) => new DOMParser().parseFromString(html, 'text/html').body;

export const readableText = (html: string) =>
  (parseHtml(html).textContent ?? '').replace(/\s+/g, ' ').trim();

/** Sin enlaces: la opción es un botón, y tocar el enlace sacaría de la app con el test a medias. */
function withoutLinks(html: string): string {
  if (!/<a[\s>]/i.test(html)) return html;
  const body = parseHtml(html);
  body.querySelectorAll('a').forEach((link) => link.replaceWith(...link.childNodes));
  return body.innerHTML;
}

/** Lo que se ve de una respuesta: dos que se leen igual son la misma aunque cambie su HTML. */
function visibleAnswer(html: string): string {
  const images = [...parseHtml(html).querySelectorAll('img')].map((img) => img.getAttribute('src'));
  return [readableText(html).toLocaleLowerCase('es'), ...images].join('\n').trim();
}

/** Lo que se lee de cada nota, que no cambia mientras dura el test. */
const readings = new WeakMap<StudyNote, { question: string; answer: string }>();
function reading(note: StudyNote) {
  let read = readings.get(note);
  if (!read) {
    const sides = noteSides(note);
    read = {
      question: visibleAnswer(cardHtml(sides.front)),
      answer: visibleAnswer(cardHtml(sides.back)),
    };
    readings.set(note, read);
  }
  return read;
}

/** Si hay alguna pregunta con al menos una respuesta mala que ofrecer: con todas iguales no hay test. */
export function hasDifferentAnswers(notes: StudyNote[]): boolean {
  // Se comparan las distintas: en un mazo con todas iguales no hay que mirar cada pareja.
  const seen = new Map<string, { question: string; answer: string }>();
  for (const note of notes) {
    const one = reading(note);
    const key = `${one.question}\u0000${one.answer}`;
    if (!one.answer || seen.has(key)) continue;
    for (const other of seen.values())
      if (other.answer !== one.answer && other.question !== one.question) return true;
    seen.set(key, one);
  }
  return false;
}

/**
 * La respuesta de `notes[targetIndex]` mezclada con hasta tres de otras notas. Se descartan las que
 * se leen igual que la correcta (o que otra ya elegida), las vacías y las de notas con la misma
 * pregunta: también serían respuestas válidas y el test las daría por falladas.
 */
export function createQuizOptions(notes: StudyNote[], targetIndex: number): QuizOption[] {
  const target = notes[targetIndex];
  if (!target) return [];
  const sides = noteSides(target);
  const question = visibleAnswer(cardHtml(sides.front));
  const correct = cardHtml(sides.back);
  const seen = new Set([visibleAnswer(correct), '']);
  const options: QuizOption[] = [{ html: withoutLinks(correct), isCorrect: true }];
  for (const note of shuffleArray(notes.filter((_, index) => index !== targetIndex))) {
    if (options.length > WRONG_OPTIONS) break;
    const other = noteSides(note);
    const html = cardHtml(other.back);
    const answer = visibleAnswer(html);
    if (seen.has(answer) || visibleAnswer(cardHtml(other.front)) === question) continue;
    seen.add(answer);
    options.push({ html: withoutLinks(html), isCorrect: false });
  }
  return shuffleArray(options);
}
