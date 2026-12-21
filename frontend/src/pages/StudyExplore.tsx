import { noteSides } from '../lib/noteFields';
import { StudyLoading } from '../components/StudyLoading';
import { StudyBar, StudyCount } from '../components/StudyBar';
import StudyLoadError from '../components/StudyLoadError';
import toast from 'react-hot-toast';
import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { marked } from 'marked';
import { useDeckStudyLoader } from '../hooks/useDeckStudyData';
import { Deck, Note } from '../types';
import FlashCard from '../components/FlashCard';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { sanitizeHtml } from '../lib/utils';
import { useReturnToDeck } from '../utils/returnToDeck';

function StudyExplore() {
  const { deckId } = useParams<{ deckId: string }>();
  const navigate = useNavigate();
  const loadStudyData = useDeckStudyLoader();
  const returnToDeck = useReturnToDeck(deckId);

  const [deck, setDeck] = useState<Deck | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);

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
        setDeck(d);
        setNotes(allNotes.reverse());
      } catch {
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [deckId, navigate, reloadKey, loadStudyData]);

  // La cara y la tarjeta cambian a la vez: la nueva entra ya por el frente, sin enseñar su dorso.
  const move = (step: number) => {
    setIsFlipped(false);
    setCurrentIndex((prev) => (prev + step + notes.length) % notes.length);
  };
  const handleNext = () => move(1);
  const handlePrev = () => move(-1);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        (e.target instanceof Element &&
          e.target.closest('button, input, textarea, select, [contenteditable="true"]'))
      )
        return;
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
  }, [notes.length]);

  const currentNote = notes[currentIndex];
  const sides = useMemo(
    () => (currentNote ? noteSides(currentNote) : { front: '', back: '' }),
    [currentNote],
  );
  const frontHtml = useMemo(() => sanitizeHtml(marked.parse(sides.front) as string), [sides.front]);
  const backHtml = useMemo(() => sanitizeHtml(marked.parse(sides.back) as string), [sides.back]);

  if (loadError)
    return <StudyLoadError deckId={deckId} onRetry={() => setReloadKey((key) => key + 1)} />;

  if (loading) {
    return <StudyLoading deckId={deckId} title="Modo paseo" />;
  }

  if (!deck || notes.length === 0) {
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
        <p style={{ color: 'var(--text-muted)' }}>No hay tarjetas en este mazo.</p>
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
        deckName={deck?.name}
        title="Modo paseo"
        onBack={returnToDeck}
        end={<StudyCount current={currentIndex + 1} total={notes.length} />}
      />

      <div className="explore-stage">
        <div className="explore-controls">
          <button
            className="icon-btn icon-btn--round"
            onClick={handlePrev}
            aria-label="Tarjeta anterior"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div>
            <FlashCard
              front={frontHtml}
              back={backHtml}
              isFlipped={isFlipped}
              onFlip={() => setIsFlipped(!isFlipped)}
              cardState="new"
            />
          </div>

          <button
            className="icon-btn icon-btn--round"
            onClick={handleNext}
            aria-label="Tarjeta siguiente"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        <div className="explore-hint">
          Toca la tarjeta
          <span className="kbd-hint">
            {' '}
            o pulsa <kbd>Espacio</kbd>
          </span>{' '}
          para girar
          <span className="kbd-hint">
            <br />
            Usa <kbd>flecha izquierda</kbd> y <kbd>flecha derecha</kbd> para navegar
          </span>
        </div>
      </div>
    </div>
  );
}

export default StudyExplore;
