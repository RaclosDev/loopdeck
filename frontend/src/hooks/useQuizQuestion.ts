import { useCallback, useEffect, useState } from 'react';
import type { StudyNote } from '../types';
import { createQuizOptions, hasQuizNotes, type QuizOption } from '../utils/quizOptions';

/** La pregunta en curso de un test, con sus opciones y lo que se ha elegido. */
export function useQuizQuestion(notes: StudyNote[], hasMore: boolean) {
  const [index, setIndex] = useState(0);
  const [options, setOptions] = useState<QuizOption[]>([]);
  const [selected, setSelected] = useState<QuizOption | null>(null);
  /** Ya se ha pasado por alguna pregunta: la siguiente recibe el foco al aparecer. */
  const [started, setStarted] = useState(false);

  // Las opciones se crean una vez por pregunta: que llegue otro tramo a mitad no las cambia.
  const ready = !!notes[index] && (hasQuizNotes(notes) || !hasMore);
  useEffect(() => {
    if (ready && options.length === 0) setOptions(createQuizOptions(notes, index));
  }, [ready, options.length, notes, index]);

  const show = useCallback((position: number) => {
    setIndex(position);
    setOptions([]);
    setSelected(null);
    setStarted(true);
  }, []);

  return { index, options, selected, setSelected, show, started, waiting: options.length === 0 };
}
