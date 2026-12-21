import { marked } from 'marked';
import { noteSides } from '../lib/noteFields';
import { sanitizeHtml } from '../lib/utils';
import type { Note } from '../types';

export interface QuizOption {
  html: string;
  isCorrect: boolean;
}

const WRONG_OPTIONS = 3;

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
export function createQuizOptions(notes: Note[], targetIndex: number): QuizOption[] {
  const target = notes[targetIndex];
  if (!target) return [];
  const sides = noteSides(target);
  const question = visibleAnswer(renderSide(sides.front));
  const correct = renderSide(sides.back);
  const seen = new Set([visibleAnswer(correct), '']);
  const options: QuizOption[] = [{ html: correct, isCorrect: true }];
  for (const note of shuffleArray(notes.filter((_, index) => index !== targetIndex))) {
    if (options.length > WRONG_OPTIONS) break;
    const other = noteSides(note);
    const html = renderSide(other.back);
    const answer = visibleAnswer(html);
    if (seen.has(answer) || visibleAnswer(renderSide(other.front)) === question) continue;
    seen.add(answer);
    options.push({ html, isCorrect: false });
  }
  return shuffleArray(options);
}
