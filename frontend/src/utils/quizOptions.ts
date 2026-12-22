import { marked } from 'marked';
import { noteSides } from '../lib/noteFields';
import { sanitizeHtml } from '../lib/utils';
import type { StudyNote } from '../types';

export interface QuizOption {
  html: string;
  isCorrect: boolean;
}

const WRONG_OPTIONS = 3;
/** Notas cargadas con las que ya se puede hacer una pregunta con todas sus opciones. */
const MIN_QUIZ_NOTES = WRONG_OPTIONS + 1;

/** Si lo cargado da para una pregunta completa. */
export const hasQuizNotes = (notes: StudyNote[]) => notes.length >= MIN_QUIZ_NOTES;

export function shuffleArray<T>(array: T[]): T[] {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const renderSide = (text: string) => sanitizeHtml(marked.parse(text) as string);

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

/**
 * La respuesta de `notes[targetIndex]` mezclada con hasta tres de otras notas. Se descartan las que
 * se leen igual que la correcta (o que otra ya elegida), las vacías y las de notas con la misma
 * pregunta: también serían respuestas válidas y el test las daría por falladas.
 */
export function createQuizOptions(notes: StudyNote[], targetIndex: number): QuizOption[] {
  const target = notes[targetIndex];
  if (!target) return [];
  const sides = noteSides(target);
  const question = visibleAnswer(renderSide(sides.front));
  const correct = renderSide(sides.back);
  const seen = new Set([visibleAnswer(correct), '']);
  const options: QuizOption[] = [{ html: withoutLinks(correct), isCorrect: true }];
  for (const note of shuffleArray(notes.filter((_, index) => index !== targetIndex))) {
    if (options.length > WRONG_OPTIONS) break;
    const other = noteSides(note);
    const html = renderSide(other.back);
    const answer = visibleAnswer(html);
    if (seen.has(answer) || visibleAnswer(renderSide(other.front)) === question) continue;
    seen.add(answer);
    options.push({ html: withoutLinks(html), isCorrect: false });
  }
  return shuffleArray(options);
}
