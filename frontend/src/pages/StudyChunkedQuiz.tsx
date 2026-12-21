import { StudyLoading } from '../components/StudyLoading';
import { StudyBar, StudyCount } from '../components/StudyBar';
import StudyLoadError from '../components/StudyLoadError';
import toast from 'react-hot-toast';
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useDeckStudyLoader } from '../hooks/useDeckStudyData';
import { Note } from '../types';
import QuizFinished from '../components/QuizFinished';
import QuizQuestion from '../components/QuizQuestion';
import { SelectMenu } from '@/components/ui/select-menu';
import { createQuizOptions, type QuizOption } from '../utils/quizOptions';
import { useUnsavedWork } from '../lib/reloadGuard';
import { useReturnToDeck } from '../utils/returnToDeck';

function StudyChunkedQuiz() {
  const { deckId } = useParams<{ deckId: string }>();
  const navigate = useNavigate();
  const returnToDeck = useReturnToDeck(deckId);
  const loadStudyData = useDeckStudyLoader();

  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [chunkSize, setChunkSize] = useState(10);
  const [currentChunkStart, setCurrentChunkStart] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [options, setOptions] = useState<QuizOption[]>([]);
  const [selectedOption, setSelectedOption] = useState<QuizOption | null>(null);
  /** Acierto o fallo de cada pregunta por su posición: el bloque puede cambiar de tamaño a mitad. */
  const [answers, setAnswers] = useState<Record<number, boolean>>({});
  const [isChunkFinished, setIsChunkFinished] = useState(false);

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      setLoadError(false);
      try {
        const { deck: d, notes: allNotes } = await loadStudyData(deckId!);
        if (!d) {
          toast.error('Mazo no encontrado');
          navigate('/', { replace: true });
          return;
        }
        if (allNotes.length < 2) {
          toast('Necesitas al menos 2 tarjetas para hacer un test');
          navigate(`/hub/${deckId}`, { replace: true });
          return;
        }

        // Los bloques siguen el orden del mazo: aquí las notas no se barajan.
        setNotes(allNotes);
        setCurrentChunkStart(0);
        setCurrentIndex(0);
        setAnswers({});
        setIsChunkFinished(false);
        setOptions(createQuizOptions(allNotes, 0));
        setSelectedOption(null);
      } catch {
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [deckId, navigate, reloadKey, loadStudyData]);

  const chunkEnd = Math.min(currentChunkStart + chunkSize, notes.length);
  const currentChunkLength = chunkEnd - currentChunkStart;
  const isLastOfChunk = currentIndex + 1 >= chunkEnd;
  const isLastChunk = chunkEnd >= notes.length;
  // Entre bloques también: al recargar se volvería al primero.
  useUnsavedWork(Object.keys(answers).length > 0 && !(isChunkFinished && isLastChunk));

  const showQuestion = (index: number) => {
    setCurrentIndex(index);
    setOptions(createQuizOptions(notes, index));
    setSelectedOption(null);
  };

  const handleOptionClick = (option: QuizOption) => {
    if (selectedOption !== null) return; // already answered
    setSelectedOption(option);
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

  if (loadError)
    return <StudyLoadError deckId={deckId} onRetry={() => setReloadKey((key) => key + 1)} />;

  if (loading) {
    return <StudyLoading deckId={deckId} title="Test por bloques" />;
  }

  if (isChunkFinished) {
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
              aria-label="Tamaño del bloque"
              value={String(chunkSize)}
              onChange={(value) => changeChunkSize(parseInt(value, 10))}
              options={['5', '10', '20', '50'].map((size) => ({ value: size, label: size }))}
            />
          </div>

          <span className="study-subbar__total">
            {currentIndex + 1} de {notes.length} en total
          </span>
        </div>
      </div>
      {notes[currentIndex] && (
        <QuizQuestion
          note={notes[currentIndex]}
          options={options}
          selected={selectedOption}
          onSelect={handleOptionClick}
          nextLabel={isLastOfChunk ? 'Finalizar bloque' : 'Siguiente'}
          onNext={handleNext}
        />
      )}
    </div>
  );
}

export default StudyChunkedQuiz;
