import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { StudyLoading } from '../components/StudyLoading';
import { StudyBar, StudyCount } from '../components/StudyBar';
import StudyLoadError from '../components/StudyLoadError';
import StudyMore from '../components/StudyMore';
import QuizFinished from '../components/QuizFinished';
import QuizQuestion from '../components/QuizQuestion';
import { SelectMenu } from '@/components/ui/select-menu';
import { useQuizQuestion } from '../hooks/useQuizQuestion';
import { useStudyNotes } from '../hooks/useStudyNotes';
import { hasQuizNotes, type QuizOption } from '../utils/quizOptions';
import { useUnsavedWork } from '../lib/reloadGuard';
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

  const tooShort = !!deck && total < 2;
  useEffect(() => {
    if (!tooShort) return;
    toast('Necesitas al menos 2 tarjetas para hacer un test');
    void navigate(`/hub/${deckId}`, { replace: true });
  }, [tooShort, deckId, navigate]);

  const chunkEnd = Math.min(currentChunkStart + chunkSize, total);
  const currentChunkLength = chunkEnd - currentChunkStart;
  const isLastOfChunk = currentIndex + 1 >= chunkEnd;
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
    if (isLastOfChunk) setIsChunkFinished(true);
    else showQuestion(currentIndex + 1);
  };

  const startChunk = (start: number) => {
    setCurrentChunkStart(start);
    setAnswers((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([index]) => Number(index) < start)),
    );
    setIsChunkFinished(false);
    showQuestion(start);
  };

  /** Con un bloque más corto, la pregunta actual puede caer en un bloque posterior. */
  const changeChunkSize = (size: number) => {
    setChunkSize(size);
    setCurrentChunkStart((start) => start + Math.floor((currentIndex - start) / size) * size);
  };

  if (study.loadError) return <StudyLoadError deckId={deckId} onRetry={study.retry} />;

  if (!deck || tooShort) {
    return <StudyLoading deckId={deckId} title="Test por bloques" />;
  }

  // Si entre tramos se han borrado tarjetas, puede no quedar ninguna más.
  if (isChunkFinished || currentIndex >= total) {
    const chunkScore = Object.entries(answers).filter(
      ([index, right]) => right && Number(index) >= currentChunkStart && Number(index) < chunkEnd,
    ).length;
    return (
      <QuizFinished
        title={isLastChunk ? '¡Mazo completado!' : '¡Bloque completado!'}
        actions={
          <>
            <button className="btn btn-secondary" onClick={() => startChunk(currentChunkStart)}>
              {currentChunkLength === 1 ? 'Repetir esta' : `Repetir estas ${currentChunkLength}`}
            </button>
            {isLastChunk ? (
              <button className="btn btn-primary" onClick={returnToDeck}>
                Volver al mazo
              </button>
            ) : (
              <button className="btn btn-primary" onClick={() => startChunk(chunkEnd)}>
                Siguiente bloque
              </button>
            )}
          </>
        }
      >
        Aciertos en este bloque: <strong>{chunkScore}</strong> de {currentChunkLength}
      </QuizFinished>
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
            current={currentIndex - currentChunkStart + 1}
            total={currentChunkLength}
            label="Pregunta"
          />
        }
      />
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

          <span className="study-subbar__total">
            {currentIndex + 1} de {total} en total
          </span>
        </div>
      </div>
      {question.waiting ? (
        <StudyMore failed={study.moreFailed} onRetry={() => void study.loadMore()} />
      ) : (
        <QuizQuestion
          note={notes[currentIndex]}
          options={options}
          selected={selected}
          onSelect={handleOptionClick}
          nextLabel={isLastOfChunk ? 'Finalizar bloque' : 'Siguiente'}
          onNext={handleNext}
          takeFocus={question.started}
        />
      )}
    </div>
  );
}

export default StudyChunkedQuiz;
