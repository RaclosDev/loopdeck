import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { StudyLoading } from '../components/StudyLoading';
import { StudyBar, StudyCount } from '../components/StudyBar';
import StudyLoadError from '../components/StudyLoadError';
import StudyMore from '../components/StudyMore';
import SessionResult from '../components/SessionResult';
import QuizQuestion from '../components/QuizQuestion';
import { useQuizQuestion } from '../hooks/useQuizQuestion';
import { useStudyNotes } from '../hooks/useStudyNotes';
import { hasDifferentAnswers, hasQuizNotes, type QuizOption } from '../utils/quizOptions';
import { useUnsavedWork } from '../lib/reloadGuard';
import { missedText } from '../lib/countText';
import { useReturnToDeck } from '../utils/returnToDeck';

/** Repetir empieza otro test: preguntas en otro orden y el marcador a cero. */
function StudyQuiz() {
  const { deckId = '' } = useParams<{ deckId: string }>();
  const [round, setRound] = useState(0);
  return (
    <QuizRound key={`${deckId}-${round}`} deckId={deckId} onRepeat={() => setRound((n) => n + 1)} />
  );
}

function QuizRound({ deckId, onRepeat }: { deckId: string; onRepeat: () => void }) {
  const navigate = useNavigate();
  const returnToDeck = useReturnToDeck(deckId);

  const [position, setPosition] = useState(0);
  const study = useStudyNotes(deckId, 'random', { position, enough: hasQuizNotes });
  const { deck, notes, total, hasMore } = study;
  const question = useQuizQuestion(notes, hasMore);
  const { index, options, selected } = question;
  const [score, setScore] = useState(0);
  const [missed, setMissed] = useState<number[]>([]);
  /** Segunda vuelta solo con las falladas: sus posiciones, y por cuál va. */
  const [retry, setRetry] = useState<number[] | null>(null);
  const [step, setStep] = useState(0);
  const count = retry ? retry.length : total;
  const [isFinished, setIsFinished] = useState(false);

  // Una recarga por versión nueva espera a que termine el test empezado.
  useUnsavedWork(!isFinished && (index > 0 || selected !== null));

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

  const handleOptionClick = (option: QuizOption) => {
    if (selected !== null) return; // already answered
    question.setSelected(option);
    if (option.isCorrect) setScore((prev) => prev + 1);
    else setMissed((prev) => [...prev, index]);
  };

  const isLast = step + 1 >= count;
  const handleNext = () => {
    if (isLast) {
      setIsFinished(true);
      return;
    }
    setStep(step + 1);
    question.show(retry ? retry[step + 1] : index + 1);
    if (!retry) setPosition(index + 1);
  };
  const retryMissed = () => {
    setRetry(missed);
    setMissed([]);
    setScore(0);
    setStep(0);
    setIsFinished(false);
    question.show(missed[0]);
  };

  if (study.loadError) return <StudyLoadError deckId={deckId} title="Test" onRetry={study.retry} />;

  if (!deck || tooShort) {
    return <StudyLoading deckId={deckId} title="Test" />;
  }

  // Si entre tramos se han borrado tarjetas, puede no quedar ninguna más.
  if (isFinished || index >= total)
    return (
      <SessionResult
        title="Test terminado"
        note={deck.name}
        figures={[
          {
            label: 'Aciertos',
            value: `${score} de ${Math.min(step + Number(selected !== null), count)}`,
          },
        ]}
        poor={missed.length > score}
        actions={
          <>
            {missed.length > 0 && (
              <button className="btn btn-primary" onClick={retryMissed}>
                {missedText(missed.length)}
              </button>
            )}
            <button
              className={`btn ${missed.length > 0 ? 'btn-secondary' : 'btn-primary'}`}
              onClick={onRepeat}
            >
              Repetir todo
            </button>
            <button className="btn btn-secondary" onClick={returnToDeck}>
              Volver al mazo
            </button>
          </>
        }
      />
    );

  return (
    <div className="study-container">
      <StudyBar
        deckId={deckId}
        title="Test"
        onBack={returnToDeck}
        end={<StudyCount current={step + 1} total={count} label="Pregunta" />}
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
