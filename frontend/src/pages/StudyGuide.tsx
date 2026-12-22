import { noteSides } from '../lib/noteFields';
import { StudyLoading } from '../components/StudyLoading';
import { StudyBar } from '../components/StudyBar';
import StudyLoadError from '../components/StudyLoadError';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useStudyNotes } from '../hooks/useStudyNotes';
import StudyMore from '../components/StudyMore';
import { useReturnTo } from '../hooks/useReturnTo';
import { cardHtml } from '../lib/cardHtml';
import { cardsText } from '../lib/countText';

/** Notas que se pintan de cada vez: el resto llega al acercarse al final de la lista. */
const GUIDE_PAGE = 30;

function StudyGuide() {
  const { deckId = '' } = useParams<{ deckId: string }>();
  const navigate = useNavigate();
  const returnTo = useReturnTo();
  const [visible, setVisible] = useState(GUIDE_PAGE);
  const study = useStudyNotes(deckId, 'oldest', { position: visible });
  const { deck, notes, total } = study;
  const moreRef = useRef<HTMLDivElement>(null);

  // Convertir cada nota a HTML cuesta: se hace una vez por nota y solo para las que se ven.
  const parsed = useMemo(() => new Map<string, { frontHtml: string; backHtml: string }>(), [deck]);
  const parsedNotes = useMemo(() => {
    return notes.slice(0, visible).map((note, index) => {
      let html = parsed.get(note.id);
      if (!html) {
        const sides = noteSides(note);
        html = {
          frontHtml: cardHtml(sides.front),
          backHtml: cardHtml(sides.back),
        };
        parsed.set(note.id, html);
      }
      return { id: note.id, index, ...html };
    });
  }, [notes, visible, parsed]);

  const hasMore = visible < notes.length;
  useEffect(() => {
    const marker = moreRef.current;
    if (!hasMore || !marker) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(notes.length);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting))
          setVisible((count) => Math.min(count + GUIDE_PAGE, notes.length));
      },
      { rootMargin: '1200px 0px' },
    );
    observer.observe(marker);
    return () => observer.disconnect();
  }, [hasMore, visible, notes.length]);

  if (study.loadError) return <StudyLoadError deckId={deckId} title="Guía" onRetry={study.retry} />;

  if (!deck) return <StudyLoading deckId={deckId} title="Guía" shape="list" />;

  return (
    <div className="animate-fade-in study-guide-page">
      <StudyBar
        deckId={deckId}
        deckName={deck.name}
        title="Guía"
        onBack={() => returnTo(`/hub/${deckId}`)}
        end={<span className="study-bar__count">{cardsText(total)}</span>}
      />

      {notes.length === 0 ? (
        <div className="page-state">
          <h2>Aún no hay tarjetas</h2>
        </div>
      ) : (
        <div className="guide-list">
          {parsedNotes.map((item) => (
            <article key={item.id} className="paper-sheet guide-note">
              <div
                className="flashcard-content guide-note__front"
                dangerouslySetInnerHTML={{ __html: item.frontHtml }}
              />
              <div
                className="flashcard-content"
                dangerouslySetInnerHTML={{ __html: item.backHtml }}
              />
            </article>
          ))}
          {hasMore && <div ref={moreRef} aria-hidden="true" style={{ height: 1 }} />}
          {!hasMore && study.hasMore && (
            <StudyMore failed={study.moreFailed} onRetry={() => void study.loadMore()} />
          )}
        </div>
      )}

      {notes.length > 0 && (
        <div className="quiz-next">
          <button className="btn btn-primary" onClick={() => navigate(`/study/${deckId}`)}>
            Repasar
          </button>
        </div>
      )}
    </div>
  );
}

export default StudyGuide;
