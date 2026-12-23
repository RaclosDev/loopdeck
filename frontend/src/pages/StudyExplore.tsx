import { isLongCardContent, noteSides } from '../lib/noteFields';
import { StudyLoading } from '../components/StudyLoading';
import { StudyBar, StudyCount } from '../components/StudyBar';
import StudyLoadError from '../components/StudyLoadError';
import { useState, useEffect, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { cardHtml } from '../lib/cardHtml';
import { useStudyNotes } from '../hooks/useStudyNotes';
import StudyMore from '../components/StudyMore';
import FlashCard from '../components/FlashCard';
import ListenButton from '../components/ListenButton';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useUnsavedWork } from '../lib/reloadGuard';
import { useReturnToDeck } from '../utils/returnToDeck';

function StudyExplore() {
  const { deckId = '' } = useParams<{ deckId: string }>();
  const returnToDeck = useReturnToDeck(deckId);

  const [place, setPlace] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  // Una recarga por versión nueva volvería a la primera tarjeta.
  useUnsavedWork(place > 0);
  const study = useStudyNotes(deckId, 'oldest', { position: place });
  const { deck, notes, total, hasMore } = study;
  // Si entre tramos se han borrado tarjetas, la última puede haber quedado antes.
  const currentIndex = hasMore ? place : Math.min(place, Math.max(notes.length - 1, 0));

  // La cara y la tarjeta cambian a la vez: la nueva entra ya por el frente, sin enseñar su dorso.
  // Si faltan tramos, detrás de la última cargada se espera a la siguiente.
  const canGoBack = currentIndex > 0;
  const canGoOn = currentIndex < (hasMore ? notes.length : notes.length - 1);
  const move = (step: 1 | -1) => {
    if (step > 0 ? !canGoOn : !canGoBack) return;
    setIsFlipped(false);
    setPlace(currentIndex + step);
  };
  const handleNext = () => move(1);
  const handlePrev = () => move(-1);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        (e.target instanceof Element &&
          e.target.closest('input, textarea, select, [contenteditable="true"]'))
      )
        return;
      // Con el foco en un botón, Espacio e Intro son suyos; las flechas siguen pasando tarjetas.
      const onButton = e.target instanceof Element && e.target.closest('button, a');
      if (onButton && (e.key === ' ' || e.key === 'Enter')) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const currentNote = notes[currentIndex];
  const sides = useMemo(
    () => (currentNote ? noteSides(currentNote) : { front: '', back: '' }),
    [currentNote],
  );
  const frontHtml = useMemo(() => cardHtml(sides.front), [sides.front]);
  const backHtml = useMemo(() => cardHtml(sides.back), [sides.back]);

  if (study.loadError)
    return <StudyLoadError deckId={deckId} title="Paseo" onRetry={study.retry} />;

  if (!deck) {
    return <StudyLoading deckId={deckId} title="Paseo" />;
  }

  if (notes.length === 0) {
    return (
      <div
        className="study-container"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <h1 className="study-title">No hay tarjetas en este mazo</h1>
        <button className="btn btn-primary" onClick={returnToDeck}>
          Volver al mazo
        </button>
      </div>
    );
  }

  return (
    <div className="study-container">
      <StudyBar
        deckId={deckId}
        deckName={deck.name}
        title="Paseo"
        onBack={returnToDeck}
        end={
          <>
            {currentNote && (
              <ListenButton
                deckId={deckId}
                html={isFlipped ? backHtml : frontHtml}
                side={isFlipped && currentNote.noteType !== 'cloze' ? 'back' : 'front'}
                face={`${currentNote.id}-${isFlipped}`}
              />
            )}
            <StudyCount current={currentIndex + 1} total={total} />
          </>
        }
      />

      <div className="explore-stage">
        <div className="explore-controls">
          <button
            className="icon-btn icon-btn--round"
            onClick={handlePrev}
            aria-disabled={!canGoBack}
            aria-label="Tarjeta anterior"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div>
            {currentNote ? (
              <FlashCard
                front={frontHtml}
                back={backHtml}
                isFlipped={isFlipped}
                reversible
                reading={isLongCardContent(frontHtml) || isLongCardContent(backHtml)}
                onFlip={() => setIsFlipped((flipped) => !flipped)}
                cardState="new"
              />
            ) : (
              <StudyMore failed={study.moreFailed} onRetry={() => void study.loadMore()} />
            )}
          </div>

          <button
            type="button"
            className="btn btn-primary explore-flip"
            disabled={!currentNote}
            onClick={() => setIsFlipped((flipped) => !flipped)}
          >
            Girar
          </button>

          <button
            className="icon-btn icon-btn--round"
            onClick={handleNext}
            aria-disabled={!canGoOn}
            aria-label="Tarjeta siguiente"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default StudyExplore;
