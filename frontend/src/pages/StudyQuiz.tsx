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
import { createQuizOptions, shuffleArray, type QuizOption } from '../utils/quizOptions';
import { useUnsavedWork } from '../lib/reloadGuard';
import { useReturnToDeck } from '../utils/returnToDeck';

function StudyQuiz() {
  const { deckId } = useParams<{ deckId: string }>();
  const navigate = useNavigate();
  const returnToDeck = useReturnToDeck(deckId);
  const loadStudyData = useDeckStudyLoader();

  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [options, setOptions] = useState<QuizOption[]>([]);
  const [selectedOption, setSelectedOption] = useState<QuizOption | null>(null);
  const [score, setScore] = useState(0);
  const [isFinished, setIsFinished] = useState(false);

  // Una recarga por versión nueva espera a que termine el test empezado.
  useUnsavedWork(!isFinished && (currentIndex > 0 || selectedOption !== null));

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

        const shuffledNotes = shuffleArray(allNotes);
        setNotes(shuffledNotes);
        setOptions(createQuizOptions(shuffledNotes, 0));
        setSelectedOption(null);
        setCurrentIndex(0);
        setScore(0);
        setIsFinished(false);
      } catch {
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [deckId, navigate, reloadKey, loadStudyData]);

  const handleOptionClick = (option: QuizOption) => {
    if (selectedOption !== null) return; // already answered
    setSelectedOption(option);

    if (option.isCorrect) {
      setScore((prev) => prev + 1);
    }
  };

  const handleNext = () => {
    if (currentIndex + 1 >= notes.length) {
      setIsFinished(true);
    } else {
      const nextIndex = currentIndex + 1;
      setCurrentIndex(nextIndex);
      setOptions(createQuizOptions(notes, nextIndex));
      setSelectedOption(null);
    }
  };

  if (loadError)
    return <StudyLoadError deckId={deckId} onRetry={() => setReloadKey((key) => key + 1)} />;

  if (loading) {
    return <StudyLoading deckId={deckId} title="Test de opciones" />;
  }

  if (isFinished)
    return (
      <QuizFinished
        title="¡Test terminado!"
        actions={
          <button className="btn btn-primary" onClick={returnToDeck}>
            Volver al mazo
          </button>
        }
      >
        Has acertado <strong>{score}</strong> de {notes.length}
      </QuizFinished>
    );

  return (
    <div className="study-container">
      <StudyBar
        deckId={deckId}
        title="Test de opciones"
        onBack={returnToDeck}
        end={<StudyCount current={currentIndex + 1} total={notes.length} label="Pregunta" />}
      />
      {notes[currentIndex] && (
        <QuizQuestion
          note={notes[currentIndex]}
          options={options}
          selected={selectedOption}
          onSelect={handleOptionClick}
          nextLabel={currentIndex + 1 >= notes.length ? 'Ver resultado' : 'Siguiente'}
          onNext={handleNext}
        />
      )}
    </div>
  );
}

export default StudyQuiz;
