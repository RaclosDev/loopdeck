import { noteSides } from '../lib/noteFields';
import { StudyLoading } from '../components/StudyLoading';
import { StudyBar } from '../components/StudyBar';
import StudyLoadError from '../components/StudyLoadError';
import toast from 'react-hot-toast';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useDeckStudyLoader } from '../hooks/useDeckStudyData';
import { useReturnTo } from '../hooks/useReturnTo';
import { marked } from 'marked';
import { Deck, Note } from '../types';
import { sanitizeHtml } from '../lib/utils';

/** Notas que se pintan de cada vez: el resto llega al acercarse al final de la lista. */
const GUIDE_PAGE = 30;

function StudyGuide() {
  const { deckId } = useParams<{ deckId: string }>();
  const navigate = useNavigate();
  const returnTo = useReturnTo();
  const loadStudyData = useDeckStudyLoader();
  const [deck, setDeck] = useState<Deck | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [visible, setVisible] = useState(GUIDE_PAGE);
  const moreRef = useRef<HTMLDivElement>(null);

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
        setVisible(GUIDE_PAGE);
      } catch {
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [deckId, navigate, reloadKey, loadStudyData]);

  // Convertir cada nota a HTML cuesta: se hace una vez por nota y solo para las que se ven.
  const parsed = useMemo(() => new Map<string, { frontHtml: string; backHtml: string }>(), [notes]);
  const parsedNotes = useMemo(() => {
    return notes.slice(0, visible).map((note, index) => {
      let html = parsed.get(note.id);
      if (!html) {
        const sides = noteSides(note);
        html = {
          frontHtml: sanitizeHtml(marked.parse(sides.front) as string),
          backHtml: sanitizeHtml(marked.parse(sides.back) as string),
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

  if (loadError)
    return <StudyLoadError deckId={deckId} onRetry={() => setReloadKey((key) => key + 1)} />;

  if (loading) return <StudyLoading deckId={deckId} title="Guía" shape="list" />;

  if (!deck) return null;

  return (
    <div className="animate-fade-in study-guide-page">
      <StudyBar
        deckId={deckId}
        deckName={deck.name}
        title="Guía"
        onBack={() => returnTo(`/hub/${deckId}`)}
        end={<span className="study-bar__count">{notes.length} conceptos</span>}
      />

      {notes.length === 0 ? (
        <div style={{ textAlign: 'center', color: 'var(--text-muted)', marginTop: '4rem' }}>
          Este mazo está vacío. Añade algunas tarjetas primero.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          {parsedNotes.map((item) => {
            return (
              <div
                key={item.id}
                style={{
                  background: 'var(--bg-glass-strong)',
                  border: '1px solid var(--border-subtle)',

                  borderRadius: 'var(--radius-lg)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    background: 'var(--bg-glass)',
                    padding: '4px 12px',
                    fontSize: '0.75rem',
                    color: 'var(--text-muted)',
                    fontWeight: 600,
                    borderBottom: '1px solid var(--border-subtle)',
                  }}
                >
                  #{item.index + 1}
                </div>
                <div style={{ padding: '20px' }}>
                  <div style={{ marginBottom: '16px' }}>
                    <div
                      style={{
                        fontSize: '0.7rem',
                        color: 'var(--text-muted)',
                        marginBottom: '8px',
                        fontWeight: 600,
                        letterSpacing: '1px',
                      }}
                    >
                      PREGUNTA
                    </div>
                    <div
                      className="flashcard-content"
                      style={{ fontSize: '1.1rem' }}
                      dangerouslySetInnerHTML={{ __html: item.frontHtml }}
                    />
                  </div>

                  <div
                    style={{
                      width: '40%',
                      height: '1px',
                      background: 'var(--border-subtle)',
                      margin: '0 auto 16px auto',
                    }}
                  />

                  <div>
                    <div
                      style={{
                        fontSize: '0.7rem',
                        color: 'var(--accent-primary-light)',
                        marginBottom: '8px',
                        fontWeight: 600,
                        letterSpacing: '1px',
                      }}
                    >
                      RESPUESTA
                    </div>
                    <div
                      className="flashcard-content"
                      dangerouslySetInnerHTML={{ __html: item.backHtml }}
                      style={{ color: 'var(--text-primary)', fontSize: '1.1rem' }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
          {hasMore && <div ref={moreRef} aria-hidden="true" style={{ height: 1 }} />}
        </div>
      )}

      <div style={{ textAlign: 'center', marginTop: '3rem' }}>
        <p style={{ color: 'var(--text-muted)', marginBottom: '1rem' }}>
          ¿Ya te suenan los conceptos?
        </p>
        <button className="btn btn-primary" onClick={() => navigate(`/study/${deckId}`)}>
          Empezar a Memorizar
        </button>
      </div>
    </div>
  );
}

export default StudyGuide;
