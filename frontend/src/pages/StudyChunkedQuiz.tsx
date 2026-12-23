import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { StudyLoading } from '../components/StudyLoading';
import { StudyBar, StudyCount } from '../components/StudyBar';
import StudyLoadError from '../components/StudyLoadError';
import StudyMore from '../components/StudyMore';
import SessionResult from '../components/SessionResult';
import QuizQuestion from '../components/QuizQuestion';
import { SelectMenu } from '@/components/ui/select-menu';
import { useQuizQuestion } from '../hooks/useQuizQuestion';
import { useStudyNotes } from '../hooks/useStudyNotes';
import { hasDifferentAnswers, hasQuizNotes, type QuizOption } from '../utils/quizOptions';
import { useUnsavedWork } from '../lib/reloadGuard';
import { missedText } from '../lib/countText';
import { useReturnToDeck } from '../utils/returnToDeck';

function StudyChunkedQuiz() {
  const { deckId = '' } = useParams<{ deckId: string }>();
  const navigate = useNavigate();
  const returnToDeck = useReturnToDeck(deckId);

  const [position, setPosition] = useState(0);
  // Los bloques siguen el orden del mazo: aquí las notas no se barajan.
  const study = useStudyNotes(deckId, 'newest', { position, enough: hasQuizNotes });
  const { deck, notes, total, hasMore } = study;
  const question = useQuizQuestion(notes, hasMore);
  const { index: currentIndex, options, selected } = question;

  const [chunkSize, setChunkSize] = useState(10);
  const [currentChunkStart, setCurrentChunkStart] = useState(0);
  /** Acierto o fallo de cada pregunta por su posición: el bloque puede cambiar de tamaño a mitad. */
  const [answers, setAnswers] = useState<Record<number, boolean>>({});
  const [isChunkFinished, setIsChunkFinished] = useState(false);
  /** Otra vuelta solo con las falladas del bloque: sus posiciones, y por cuál va. */
  const [retry, setRetry] = useState<number[] | null>(null);
  const [step, setStep] = useState(0);

  const sameAnswer = useMemo(
    () => !hasMore && notes.length > 1 && !hasDifferentAnswers(notes),
    [hasMore, notes],
  );
  const tooShort = !!deck && (total < 2 || sameAnswer);
  useEffect(() => {
    if (!tooShort) return;
    toast(
      sameAnswer
        ? 'Las tarjetas repiten la pregunta o la respuesta: no hay opciones para un test'
        : 'Necesitas al menos 2 tarjetas para hacer un test',
    );
    void navigate(`/hub/${deckId}`, { replace: true });
  }, [tooShort, sameAnswer, deckId, navigate]);

  const chunkEnd = Math.min(currentChunkStart + chunkSize, total);
  const currentChunkLength = chunkEnd - currentChunkStart;
  const isLastOfRound = retry ? step + 1 >= retry.length : currentIndex + 1 >= chunkEnd;
  const isLastChunk = chunkEnd >= total;
  // Entre bloques también: al recargar se volvería al primero.
  useUnsavedWork(Object.keys(answers).length > 0 && !(isChunkFinished && isLastChunk));

  const showQuestion = (index: number) => {
    question.show(index);
    setPosition(index);
  };

  const handleOptionClick = (option: QuizOption) => {
    if (selected !== null) return; // already answered
    question.setSelected(option);
    setAnswers((prev) => ({ ...prev, [currentIndex]: option.isCorrect }));
  };

  const handleNext = () => {
    if (isLastOfRound) setIsChunkFinished(true);
    else if (retry) {
      setStep(step + 1);
      question.show(retry[step + 1]);
    } else showQuestion(currentIndex + 1);
  };

  const startChunk = (start: number) => {
    setCurrentChunkStart(start);
    setAnswers((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([index]) => Number(index) < start)),
    );
    setIsChunkFinished(false);
    setRetry(null);
    showQuestion(start);
  };
  const retryMissed = (missed: number[]) => {
    setRetry(missed);
    setStep(0);
    setIsChunkFinished(false);
    question.show(missed[0]);
  };

  /** Con un bloque más corto, la pregunta actual puede caer en un bloque posterior. */
  const changeChunkSize = (size: number) => {
    setChunkSize(size);
    setCurrentChunkStart((start) => start + Math.floor((currentIndex - start) / size) * size);
  };

  if (study.loadError)
    return <StudyLoadError deckId={deckId} title="Test por bloques" onRetry={study.retry} />;

  if (!deck || tooShort) {
    return <StudyLoading deckId={deckId} title="Test por bloques" />;
  }

  // Si entre tramos se han borrado tarjetas, puede no quedar ninguna más.
  if (isChunkFinished || currentIndex >= total) {
    const round =
      retry ?? Array.from({ length: currentChunkLength }, (_, i) => currentChunkStart + i);
    const hits = round.filter((index) => answers[index]).length;
    const missed = round.filter((index) => answers[index] === false);
    return (
      <SessionResult
        title={isLastChunk ? 'Mazo completado' : 'Bloque completado'}
        note={deck.name}
        figures={[{ label: 'Aciertos', value: `${hits} de ${round.length}` }]}
        poor={hits * 2 < round.length}
        actions={
          <>
            {!isLastChunk && (
              <button className="btn btn-primary" onClick={() => startChunk(chunkEnd)}>
                Siguiente bloque
              </button>
            )}
            {missed.length > 0 && (
              <button
                className={`btn ${isLastChunk ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => retryMissed(missed)}
              >
                {missedText(missed.length)}
              </button>
            )}
            <button
              className={`btn ${isLastChunk && missed.length === 0 ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => startChunk(currentChunkStart)}
            >
              Repetir bloque
            </button>
            <button className="btn btn-secondary" onClick={returnToDeck}>
              Volver al mazo
            </button>
          </>
        }
      />
    );
  }

  return (
    <div className="study-container">
      <StudyBar
        deckId={deckId}
        title="Test por bloques"
        onBack={returnToDeck}
        end={
          <StudyCount
            current={retry ? step + 1 : currentIndex - currentChunkStart + 1}
            total={retry ? retry.length : currentChunkLength}
            label="Pregunta"
          />
        }
      />
      {!retry && (
        <div className="study-subbar">
          <div className="study-subbar__group">
            <div className="study-subbar__field">
              <span>Preguntas por bloque</span>
              <SelectMenu
                variant="pill"
                aria-label="Preguntas por bloque"
                value={String(chunkSize)}
                onChange={(value) => changeChunkSize(parseInt(value, 10))}
                options={['5', '10', '20', '50'].map((size) => ({ value: size, label: size }))}
              />
            </div>
          </div>
        </div>
      )}
      {question.waiting ? (
        <StudyMore failed={study.moreFailed} onRetry={() => void study.loadMore()} />
      ) : (
        <QuizQuestion
          note={notes[currentIndex]}
          options={options}
          selected={selected}
          onSelect={handleOptionClick}
          nextLabel={isLastOfRound ? 'Finalizar bloque' : 'Siguiente'}
          onNext={handleNext}
          takeFocus={question.started}
        />
      )}
    </div>
  );
}

export default StudyChunkedQuiz;
