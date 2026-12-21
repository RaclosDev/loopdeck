import { isLongCardContent, parseNoteFields, renderCloze } from '../lib/noteFields';
import useStore from '../store/useStore';
import StudyLoadError from '../components/StudyLoadError';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import { marked } from 'marked';
import { ArrowLeft, Undo2, Eye, Timer, CheckCircle2, Trophy } from 'lucide-react';
import { StudyBar } from '../components/StudyBar';
import FlashCard from '../components/FlashCard';
import RatingButtons from '../components/RatingButtons';
import { useDecks } from '../hooks/useDecks';
import { useStudySession } from '../hooks/useStudySession';
import { useAuth } from '../context/AuthContext';
import { Skeleton } from '../components/ui/skeleton';
import { useReturnTo } from '../hooks/useReturnTo';
import { useUnsavedWork } from '../lib/reloadGuard';
import { htmlToText, sanitizeHtml } from '../lib/utils';
import CustomReviewScheduleDialog from '../components/CustomReviewScheduleDialog';

/** Tras mostrar la respuesta, los botones de nota ocupan el sitio del que se acaba de tocar. */
const TAP_GUARD_MS = 300;

/** Al terminar, el botón con el foco ya no existe: se lleva al titular del resultado. */
const focusOnMount = (element: HTMLElement | null) => element?.focus({ preventScroll: true });

export default function Study() {
  const { deckId } = useParams<{ deckId: string }>();
  const goTo = useReturnTo();
  const location = useLocation();
  const navigationState: unknown = location.state;
  const returnTo =
    navigationState &&
    typeof navigationState === 'object' &&
    'returnTo' in navigationState &&
    navigationState.returnTo === '/'
      ? '/'
      : `/hub/${deckId}`;
  const returnLabel = returnTo === '/' ? 'Volver a Mazos' : 'Volver al centro del mazo';
  const settings = useStore((s) => s.settings);
  const { user } = useAuth();

  const { data: decks = [], isError: deckError, refetch: retryDecks } = useDecks();
  const deck = decks.find((item) => item.id === deckId);
  const {
    queue,
    counts,
    undoStack,
    loading,
    undoing,
    loadError,
    saving,
    saveError,
    isComplete,
    isFlipped,
    sessionStats,
    loadNext,
    handleRate,
    retrySave,
    handleUndo,
    handleFlip,
    handleCustomInterval,
  } = useStudySession(deckId, settings?.studyOrder || 'new_first', user?.id);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [customScheduleOpen, setCustomScheduleOpen] = useState(false);
  useEffect(() => {
    if (!settings?.showTimer || isComplete) return;
    const timer = setInterval(
      () => setElapsedTime(Math.floor((Date.now() - sessionStats.startTime) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [settings?.showTimer, isComplete, sessionStats.startTime]);
  // Al deshacer se enseña enseguida la tarjeta que vuelve, en vez de vaciar la pantalla.
  const currentPair = undoing ?? queue[0];
  const flipped = isFlipped && !undoing;
  const note = currentPair?.note;
  const card = currentPair?.card;
  const fields = useMemo(() => (note ? parseNoteFields(note.fieldsJson || '{}') : {}), [note]);

  const intervals = useMemo(() => currentPair?.intervals ?? null, [currentPair]);

  const frontHtml = useMemo(() => {
    if (!note || !card) return '';
    if (note.noteType === 'cloze') {
      const idx = card.cardOrdinal;
      const html = sanitizeHtml(marked.parse(fields.text || '') as string);
      return renderCloze(html, idx, false);
    } else {
      if (card.cardOrdinal === 1) return sanitizeHtml(marked.parse(fields.back || '') as string);
      return sanitizeHtml(marked.parse(fields.front || '') as string);
    }
  }, [note?.id, note?.noteType, card?.id, card?.cardOrdinal, fields]);

  const backHtml = useMemo(() => {
    if (!note || !card) return '';
    if (note.noteType === 'cloze') {
      const idx = card.cardOrdinal;
      const html = sanitizeHtml(marked.parse(fields.text || '') as string);
      return renderCloze(html, idx, true);
    } else {
      if (card.cardOrdinal === 1) return sanitizeHtml(marked.parse(fields.front || '') as string);
      return sanitizeHtml(marked.parse(fields.back || '') as string);
    }
  }, [note?.id, note?.noteType, card?.id, card?.cardOrdinal, fields]);

  // Las tarjetas con mucho texto usan una disposición de lectura: tarjeta a todo
  // el espacio y controles en una fila pequeña al pie.
  const reading = useMemo(
    () => isLongCardContent(frontHtml) || isLongCardContent(backHtml),
    [frontHtml, backHtml],
  );

  // Una versión nueva no debe cortar un repaso en marcha.
  useUnsavedWork(!!card && !isComplete);

  // Un doble toque en «Mostrar respuesta» no puede calificar sin haberla leído.
  const [ratingsReady, setRatingsReady] = useState(false);
  useEffect(() => {
    if (!flipped) return setRatingsReady(false);
    const timer = setTimeout(() => setRatingsReady(true), TAP_GUARD_MS);
    return () => clearTimeout(timer);
  }, [flipped]);

  // El botón que se pulsa desaparece (mostrar la respuesta, calificar): el foco pasa a la zona de los
  // controles en vez de perderse, y la región viva lee la cara nueva.
  const controlsRef = useRef<HTMLDivElement>(null);
  const [announcement, setAnnouncement] = useState('');
  const shownCard = useRef<string | null>(null);
  useEffect(() => {
    if (!card) return;
    const first = shownCard.current === null;
    shownCard.current = card.id;
    if (first && !flipped) return;
    setAnnouncement(
      flipped ? `Respuesta: ${htmlToText(backHtml)}` : `Pregunta: ${htmlToText(frontHtml)}`,
    );
    if (document.activeElement === document.body || document.activeElement === null)
      controlsRef.current?.focus({ preventScroll: true });
  }, [card?.id, flipped, frontHtml, backHtml]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        e.defaultPrevented ||
        e.repeat ||
        loading ||
        loadError ||
        target.closest('input, textarea, select, button, a, [contenteditable="true"]')
      )
        return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!isFlipped) handleFlip();
      } else if (isFlipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleRate(parseInt(e.key));
      } else if (e.key === 'z' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        handleUndo();
      } else if (e.key === 'Escape') goTo(returnTo);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [
    isFlipped,
    card,
    queue,
    undoStack,
    goTo,
    returnTo,
    saving,
    loading,
    loadError,
    handleRate,
    handleUndo,
  ]);

  if (loadError || deckError)
    return (
      <StudyLoadError
        deckId={deckId}
        returnTo={returnTo}
        onRetry={() => {
          void retryDecks();
          void loadNext();
        }}
      />
    );

  // Ya no quedan tarjetas cargadas y las últimas respuestas siguen sin enviarse.
  if (saveError && queue.length === 0 && !undoing) {
    return (
      <div className="page-state" role="alert">
        <h1 className="study-title">Faltan respuestas por enviar</h1>
        <p>
          Están guardadas en este dispositivo y se enviarán solas, sin duplicarse, en cuanto haya
          conexión.
        </p>
        <button className="sheet-action" disabled={saving} onClick={() => void retrySave()}>
          {saving ? 'Enviando…' : 'Reintentar ahora'}
        </button>
        <button className="sheet-action" onClick={() => goTo(returnTo)}>
          {returnLabel}
        </button>
      </div>
    );
  }

  if (!undoing && (loading || (queue.length === 0 && saving))) {
    // La misma forma que la sesión: barra, tarjeta que ocupa el alto y botón a todo el ancho.
    return (
      <div
        className="study-session flex flex-col overflow-hidden mx-auto w-full max-w-3xl"
        style={{ paddingTop: '1rem', paddingBottom: '1rem' }}
        aria-busy="true"
        aria-label="Cargando repaso"
      >
        <StudyBar
          deckId={deckId}
          deckName={deck?.name}
          title="Repaso espaciado"
          onBack={() => goTo(returnTo)}
          backLabel={returnLabel}
        />
        <Skeleton className="w-full flex-1 min-h-[300px] my-4" />
        <Skeleton className="w-full h-[72px] rounded-[var(--radius-xl)]" />
        <div className="h-11 mt-6 mb-4" />
      </div>
    );
  }

  if (isComplete) {
    const elapsed = Math.round((Date.now() - sessionStats.startTime) / 1000);
    const minutes = Math.floor(elapsed / 60);
    const seconds = elapsed % 60;
    const accuracy =
      sessionStats.reviewed > 0
        ? Math.round((sessionStats.correct / sessionStats.reviewed) * 100)
        : 0;

    return (
      <div className="fade-in flex flex-col items-center justify-center min-h-[80vh] text-center px-4">
        <Trophy className="w-16 h-16 text-[var(--accent-primary)] mb-6" />
        <h2 ref={focusOnMount} tabIndex={-1} className="text-3xl font-bold mb-3 outline-none">
          ¡Sesión completada!
        </h2>
        <p className="text-muted-foreground text-lg mb-8 max-w-md">
          Has terminado todas las tarjetas de <strong className="text-primary">{deck?.name}</strong>
          .
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
            gap: '1rem',
            marginBottom: '2rem',
            width: '100%',
            maxWidth: '600px',
          }}
        >
          <div
            className="card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
          >
            <CheckCircle2 className="text-primary mb-2" size={24} />
            <div className="text-2xl font-bold">{sessionStats.reviewed}</div>
            <div className="text-xs text-muted-foreground tracking-wider font-semibold mt-1">
              TARJETAS
            </div>
          </div>
          <div
            className="card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
          >
            <div className="text-2xl font-bold text-emerald-500">{accuracy}%</div>
            <div className="text-xs text-muted-foreground tracking-wider font-semibold mt-1">
              PRECISIÓN
            </div>
          </div>
          <div
            className="card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
          >
            <Timer className="text-muted-foreground mb-2" size={24} />
            <div className="text-2xl font-bold">
              {minutes}:{seconds.toString().padStart(2, '0')}
            </div>
            <div className="text-xs text-muted-foreground tracking-wider font-semibold mt-1">
              TIEMPO
            </div>
          </div>
        </div>

        {undoStack.length > 0 && (
          <button className="sheet-action mb-4" disabled={saving} onClick={() => void handleUndo()}>
            Deshacer última revisión
          </button>
        )}
        <button
          className="btn btn-primary"
          style={{ padding: '1rem 2rem', fontSize: '1.1rem' }}
          onClick={() => goTo(returnTo)}
        >
          <ArrowLeft size={20} /> {returnLabel}
        </button>
      </div>
    );
  }

  if (queue.length === 0 && !undoing) {
    return (
      <div className="fade-in flex flex-col items-center justify-center min-h-[80vh] text-center px-4">
        <CheckCircle2 className="w-16 h-16 text-emerald-500 mb-6" />
        <h2 className="text-2xl font-bold mb-2">¡Al día!</h2>
        <p className="text-muted-foreground text-lg mb-8 max-w-md">
          No hay más tarjetas pendientes en este mazo.
        </p>
        <button
          className="btn btn-primary"
          style={{ padding: '1rem 2rem', fontSize: '1.1rem' }}
          onClick={() => goTo(returnTo)}
        >
          <ArrowLeft size={20} /> {returnLabel}
        </button>
      </div>
    );
  }

  const controlsLabel = flipped ? 'Valora tu respuesta' : 'Controles de la tarjeta';
  // Solo se frena el toque, sin cambiar el aspecto: con el teclado se puede calificar al momento.
  const ratingsStyle = { pointerEvents: ratingsReady ? 'auto' : 'none' } as const;

  return (
    <div
      className={`fade-in study-session flex flex-col overflow-hidden mx-auto w-full ${
        reading ? 'study-session--reading max-w-5xl' : 'max-w-3xl'
      }`}
      style={{
        paddingTop: reading ? '0.25rem' : '1rem',
        paddingBottom: reading ? '0.25rem' : '1rem',
      }}
    >
      <StudyBar
        deckId={deckId}
        deckName={deck?.name}
        title="Repaso espaciado"
        onBack={() => goTo(returnTo)}
        backLabel={returnLabel}
        compact={reading}
        end={
          <>
            {settings?.showTimer && (
              <span className="study-bar__timer" aria-label="Tiempo de la sesión">
                <Timer size={14} aria-hidden="true" />
                {Math.floor(elapsedTime / 60)}:{(elapsedTime % 60).toString().padStart(2, '0')}
              </span>
            )}
            <span className="study-tally">
              <span
                className="study-tally__item study-tally__item--new"
                title="Nuevas"
                aria-label={`Nuevas: ${counts.new}`}
              >
                {counts.new}
              </span>
              <span
                className="study-tally__item study-tally__item--learning"
                title="Aprendiendo"
                aria-label={`Aprendiendo: ${counts.learning}`}
              >
                {counts.learning}
              </span>
              <span
                className="study-tally__item study-tally__item--review"
                title="Revisión"
                aria-label={`Revisión: ${counts.review}`}
              >
                {counts.review}
              </span>
            </span>
          </>
        }
      />

      <div aria-live="polite" className="shrink-0 text-center text-xs text-muted-foreground">
        {saveError && 'Respuestas sin enviar: están guardadas y se reintenta solo.'}
      </div>

      {/* Card area */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          position: 'relative',
        }}
        aria-busy={!!undoing}
      >
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 0,
            padding: reading ? '0.25rem 0' : '1rem 0',
            width: '100%',
          }}
        >
          <FlashCard
            front={frontHtml}
            back={backHtml}
            isFlipped={flipped}
            onFlip={handleFlip}
            cardState={card.state}
            reading={reading}
          />
        </div>

        {/* Controls */}
        {reading ? (
          <div
            ref={controlsRef}
            tabIndex={-1}
            role="group"
            aria-label={controlsLabel}
            style={{
              outline: 'none',
              marginTop: '0.5rem',
              flexShrink: 0,
              display: 'flex',
              alignItems: 'stretch',
              gap: '0.375rem',
            }}
          >
            {!flipped ? (
              <button
                className="btn btn-primary"
                style={{ flex: 1, minHeight: '2.75rem', padding: '0 1rem', fontSize: '0.95rem' }}
                onClick={handleFlip}
              >
                <Eye size={16} /> Mostrar respuesta
              </button>
            ) : (
              <div className="flex min-w-0 flex-1" style={ratingsStyle}>
                <RatingButtons
                  compact
                  intervals={intervals}
                  onRate={handleRate}
                  onCustomSchedule={() => setCustomScheduleOpen(true)}
                />
              </div>
            )}
            <button
              onClick={handleUndo}
              disabled={undoStack.length === 0 || saving || saveError}
              aria-label="Deshacer"
              title="Deshacer"
              className={`flex h-11 w-9 sm:w-11 shrink-0 items-center justify-center rounded-md transition-colors ${
                undoStack.length === 0
                  ? 'text-muted-foreground/30 cursor-not-allowed'
                  : 'text-muted-foreground hover:bg-[var(--bg-card-hover)] hover:text-foreground cursor-pointer'
              }`}
            >
              <Undo2 size={16} />
            </button>
          </div>
        ) : (
          <div
            ref={controlsRef}
            tabIndex={-1}
            role="group"
            aria-label={controlsLabel}
            style={{
              outline: 'none',
              marginTop: '1rem',
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
              paddingBottom: '1rem',
            }}
          >
            {!flipped ? (
              <button
                className="btn btn-primary"
                style={{
                  width: '100%',
                  padding: '1.25rem',
                  fontSize: '1.25rem',
                  borderRadius: 'var(--radius-xl)',
                }}
                onClick={handleFlip}
              >
                <Eye size={20} /> Mostrar respuesta
              </button>
            ) : (
              <div style={ratingsStyle}>
                <RatingButtons
                  intervals={intervals}
                  onRate={handleRate}
                  onCustomSchedule={() => setCustomScheduleOpen(true)}
                />
              </div>
            )}

            <div className="flex justify-center mt-2">
              <button
                onClick={handleUndo}
                disabled={undoStack.length === 0 || saving || saveError}
                className={`
                  flex min-h-11 items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors
                  ${
                    undoStack.length === 0
                      ? 'text-muted-foreground/30 cursor-not-allowed'
                      : 'text-muted-foreground hover:bg-[var(--bg-card-hover)] hover:text-foreground cursor-pointer'
                  }
                `}
              >
                <Undo2 size={16} /> Deshacer
              </button>
            </div>
          </div>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <CustomReviewScheduleDialog
        open={customScheduleOpen}
        onOpenChange={setCustomScheduleOpen}
        onSchedule={(minutes) => void handleCustomInterval(minutes)}
      />
    </div>
  );
}
