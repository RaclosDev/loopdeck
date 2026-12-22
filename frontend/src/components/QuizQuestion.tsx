import { useEffect, useMemo, useRef } from 'react';
import { Check, X } from 'lucide-react';
import { noteSides } from '../lib/noteFields';
import { cardHtml } from '../lib/cardHtml';
import { readableText, type QuizOption } from '../utils/quizOptions';
import type { StudyNote } from '../types';

interface QuizQuestionProps {
  note: StudyNote;
  options: QuizOption[];
  selected: QuizOption | null;
  onSelect: (option: QuizOption) => void;
  nextLabel: string;
  onNext: () => void;
  /** Lleva el foco a la pregunta al aparecer, si sustituye a algo que lo tenía. */
  takeFocus?: boolean;
}

/**
 * Pregunta de los dos tests: la tarjeta, las opciones y, al responder, el resultado con icono y
 * texto (no solo color) y el botón de seguir, siempre a la vista. El foco acompaña: pasa al botón
 * al responder y a la pregunta nueva al avanzar.
 */
export default function QuizQuestion({
  note,
  options,
  selected,
  onSelect,
  nextLabel,
  onNext,
  takeFocus = false,
}: QuizQuestionProps) {
  const questionRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const correctRef = useRef<HTMLButtonElement>(null);
  const shownOptions = useRef(takeFocus ? null : options);
  const questionHtml = useMemo(() => cardHtml(noteSides(note).front), [note]);
  const answered = selected !== null;

  useEffect(() => {
    if (!answered) return;
    nextRef.current?.focus({ preventScroll: true });
    // Al fallar, la buena puede quedar fuera de la pantalla o debajo de «Siguiente».
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    correctRef.current?.scrollIntoView?.({
      block: 'nearest',
      behavior: still ? 'instant' : 'smooth',
    });
  }, [answered]);

  // Del 1 al 4, como las notas del repaso.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (answered || event.defaultPrevented || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as Element).closest?.('input, textarea, select, [popover]')) return;
      const option = /^[1-9]$/.test(event.key) ? options[Number(event.key) - 1] : undefined;
      if (option) onSelect(option);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [answered, options, onSelect]);

  useEffect(() => {
    // Las opciones se crean con cada pregunta, también al repetir un bloque de una sola.
    if (shownOptions.current === options) return;
    shownOptions.current = options;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    questionRef.current?.focus({ preventScroll: true });
  }, [options]);

  let result = '';
  if (selected?.isCorrect) result = 'Respuesta correcta.';
  else if (selected) {
    const correct = readableText(options.find((option) => option.isCorrect)?.html ?? '');
    result = `Respuesta incorrecta.${correct && ` La correcta es: ${correct}`}`;
  }

  return (
    <div className="quiz">
      <div ref={questionRef} tabIndex={-1} className="card quiz-question">
        <div className="flashcard-content" dangerouslySetInnerHTML={{ __html: questionHtml }} />
      </div>

      <div className="quiz-options" role="group" aria-label="Opciones">
        {options.map((option, index) => {
          const verdict = !answered
            ? null
            : option.isCorrect
              ? 'correct'
              : option === selected
                ? 'wrong'
                : 'other';
          return (
            <button
              key={index}
              ref={option.isCorrect ? correctRef : undefined}
              type="button"
              className={`quiz-option-btn${verdict ? ` is-${verdict}` : ''}`}
              // No `disabled`: quitaría el foco a quien responde con el teclado.
              aria-disabled={answered}
              onClick={() => !answered && onSelect(option)}
            >
              <span
                className="flashcard-content"
                dangerouslySetInnerHTML={{ __html: option.html }}
              />
              {verdict === 'correct' && (
                <span className="quiz-option__verdict">
                  <Check size={16} strokeWidth={3} aria-hidden="true" />
                  {selected?.isCorrect ? 'Has acertado' : 'Respuesta correcta'}
                </span>
              )}
              {verdict === 'wrong' && (
                <span className="quiz-option__verdict">
                  <X size={16} strokeWidth={3} aria-hidden="true" />
                  Tu respuesta, incorrecta
                </span>
              )}
            </button>
          );
        })}
      </div>

      <p className="sr-only" role="status">
        {result}
      </p>
      {answered && (
        <div className="quiz-next">
          <button ref={nextRef} type="button" className="btn btn-primary" onClick={onNext}>
            {nextLabel}
          </button>
        </div>
      )}
    </div>
  );
}
