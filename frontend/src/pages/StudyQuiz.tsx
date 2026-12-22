import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { StudyLoading } from '../components/StudyLoading';
import { StudyBar, StudyCount } from '../components/StudyBar';
import StudyLoadError from '../components/StudyLoadError';
import StudyMore from '../components/StudyMore';
import QuizFinished from '../components/QuizFinished';
import QuizQuestion from '../components/QuizQuestion';
import { useQuizQuestion } from '../hooks/useQuizQuestion';
import { useStudyNotes } from '../hooks/useStudyNotes';
import { hasQuizNotes, type QuizOption } from '../utils/quizOptions';
import { useUnsavedWork } from '../lib/reloadGuard';
import { useReturnToDeck } from '../utils/returnToDeck';

function StudyQuiz() {
  const { deckId = '' } = useParams<{ deckId: string }>();
  const navigate = useNavigate();
  const returnToDeck = useReturnToDeck(deckId);

  const [position, setPosition] = useState(0);
  const study = useStudyNotes(deckId, 'random', { position, enough: hasQuizNotes });
  const { deck, notes, total, hasMore } = study;
  const question = useQuizQuestion(notes, hasMore);
  const { index, options, selected } = question;
  const [score, setScore] = useState(0);
  const [isFinished, setIsFinished] = useState(false);

  // Una recarga por versión nueva espera a que termine el test empezado.
  useUnsavedWork(!isFinished && (index > 0 || selected !== null));

  const tooShort = !!deck && total < 2;
  useEffect(() => {
    if (!tooShort) return;
    toast('Necesitas al menos 2 tarjetas para hacer un test');
    void navigate(`/hub/${deckId}`, { replace: true });
  }, [tooShort, deckId, navigate]);

  const handleOptionClick = (option: QuizOption) => {
    if (selected !== null) return; // already answered
    question.setSelected(option);
    if (option.isCorrect) setScore((prev) => prev + 1);
  };

  const isLast = index + 1 >= total;
  const handleNext = () => {
    if (isLast) {
      setIsFinished(true);
      return;
    }
    question.show(index + 1);
    setPosition(index + 1);
  };

  if (study.loadError) return <StudyLoadError deckId={deckId} onRetry={study.retry} />;

  if (!deck || tooShort) {
    return <StudyLoading deckId={deckId} title="Test de opciones" />;
  }

  // Si entre tramos se han borrado tarjetas, puede no quedar ninguna más.
  if (isFinished || index >= total)
    return (
      <QuizFinished
        title="¡Test terminado!"
        actions={
          <button className="btn btn-primary" onClick={returnToDeck}>
            Volver al mazo
          </button>
        }
      >
        Has acertado <strong>{score}</strong> de{' '}
        {Math.min(index + Number(selected !== null), total)}
      </QuizFinished>
    );

  return (
    <div className="study-container">
      <StudyBar
        deckId={deckId}
        title="Test de opciones"
        onBack={returnToDeck}
        end={<StudyCount current={index + 1} total={total} label="Pregunta" />}
      />
      {question.waiting ? (
        <StudyMore
          failed={study.moreFailed}
          onRetry={() => void study.loadMore()}
          onFinish={index > 0 ? () => setIsFinished(true) : undefined}
        />
      ) : (
        <QuizQuestion
          note={notes[index]}
          options={options}
          selected={selected}
          onSelect={handleOptionClick}
          nextLabel={isLast ? 'Ver resultado' : 'Siguiente'}
          onNext={handleNext}
          takeFocus={question.started}
        />
      )}
    </div>
  );
}

export default StudyQuiz;
