import { isLongCardContent, parseNoteFields, renderCloze } from '../lib/noteFields';
import useStore from '../store/useStore';
import { useOnline } from '../hooks/useOnline';
import StudyLoadError from '../components/StudyLoadError';
import {
  useState,
  useEffect,
  useMemo,
  useRef,
  type ComponentProps,
  type ComponentType,
} from 'react';
import toast from 'react-hot-toast';
import { Link, useParams, useLocation } from 'react-router-dom';
import { cardHtml } from '../lib/cardHtml';
import { preloadNoteImages } from '../lib/preloadImages';
import { CalendarClock, Pencil, Undo2, Timer } from 'lucide-react';
import { StudyBar } from '../components/StudyBar';
import FlashCard from '../components/FlashCard';
import type NoteEditor from '../components/NoteEditor';
import ListenButton from '../components/ListenButton';
import RatingButtons from '../components/RatingButtons';
import { useDecks, useDeckStats } from '../hooks/useDecks';
import { nextDeckToReview } from '../lib/nextDeck';
import { pendingCards } from '../components/StudyCounts';
import SessionResult from '../components/SessionResult';
import { useStudySession } from '../hooks/useStudySession';
import { useAuth } from '../context/AuthContext';
import { Skeleton } from '../components/ui/skeleton';
import { GONE_NOTE } from '../lib/goneNote';
import type { Note } from '../types';
import { useReturnTo } from '../hooks/useReturnTo';
import { useUnsavedWork } from '../lib/reloadGuard';
import { returningText, useReturningCards } from '../lib/returningCards';
import CustomReviewScheduleDialog from '../components/CustomReviewScheduleDialog';

/**
 * Los botones de nota ocupan el sitio de «Mostrar respuesta», y al revés: durante este tiempo tras cada
 * cambio, el segundo toque de un doble toque no cuenta.
 */
const TAP_GUARD_MS = 300;
/** La sesión ya vuelve sola con la tarjeta cuando vence (useStudySession): aquí no hay nada que hacer. */
const nothing = () => undefined;

/** Cada mazo empieza su sesión de cero, también al seguir con el siguiente desde el resultado. */
export default function Study() {
  const { deckId } = useParams<{ deckId: string }>();
  return <StudySession key={deckId} deckId={deckId} />;
}

function StudySession({ deckId }: { deckId: string | undefined }) {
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
  const returnLabel = returnTo === '/' ? 'Volver a mis mazos' : 'Volver al mazo';
  const online = useOnline();
  const settings = useStore((s) => s.settings);
  const { user } = useAuth();

  const { data: decks = [], isError: deckError, refetch: retryDecks } = useDecks();
  const { data: deckStats = {} } = useDeckStats();
  const deck = decks.find((item) => item.id === deckId);
  const nextDeck = nextDeckToReview(decks, deckStats, deckId);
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
    replaceNote,
    handleFlip,
    handleCustomInterval,
  } = useStudySession(deckId, settings?.studyOrder || 'new_first', user?.id);
  const returning = useReturningCards(user?.id, nothing).filter((item) => item.deckId === deckId);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [customScheduleOpen, setCustomScheduleOpen] = useState(false);
  /** El editor se descarga la primera vez que se usa. */
  const [Editor, setEditor] = useState<ComponentType<ComponentProps<typeof NoteEditor>> | null>(
    null,
  );
  const [editing, setEditing] = useState<Note | null>(null);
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
      const html = cardHtml(fields.text || '');
      return renderCloze(html, idx, false);
    } else {
      if (card.cardOrdinal === 1) return cardHtml(fields.back || '');
      return cardHtml(fields.front || '');
    }
  }, [note?.id, note?.noteType, card?.id, card?.cardOrdinal, fields]);

  const backHtml = useMemo(() => {
    if (!note || !card) return '';
    if (note.noteType === 'cloze') {
      const idx = card.cardOrdinal;
      const html = cardHtml(fields.text || '');
      return renderCloze(html, idx, true);
    } else {
      if (card.cardOrdinal === 1) return cardHtml(fields.front || '');
      return cardHtml(fields.back || '');
    }
  }, [note?.id, note?.noteType, card?.id, card?.cardOrdinal, fields]);

  // Las fotos de la siguiente se piden mientras se mira esta: al pasar ya están.
  const nextNote = queue[undoing ? 0 : 1]?.note;
  useEffect(() => preloadNoteImages(nextNote), [nextNote]);

  // Las tarjetas con mucho texto usan una disposición de lectura: tarjeta a todo
  // el espacio y controles en una fila pequeña al pie.
  const reading = useMemo(
    () => isLongCardContent(frontHtml) || isLongCardContent(backHtml),
    [frontHtml, backHtml],
  );

  // Una versión nueva no debe cortar un repaso en marcha.
  useUnsavedWork(!!card && !isComplete);

  // Un doble toque en «Mostrar respuesta» no puede calificar sin haberla leído, y uno en la nota no
  // puede enseñar la respuesta siguiente. `tapsFor`: la cara para la que ya se admiten toques.
  const [tapsFor, setTapsFor] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTapsFor(flipped), TAP_GUARD_MS);
    return () => clearTimeout(timer);
  }, [flipped]);

  // Con la respuesta a la vista, que es cuando se ve la errata. Las de huecos se corrigen en Tarjetas:
  // quitar un hueco cambia qué tarjetas hay, y la sesión ya tiene las suyas.
  const editable = flipped && !!note && note.noteType !== 'cloze' && !isComplete;
  /** La tarjeta que se puede corregir ahora: mientras se descarga el editor se puede haber pasado a otra. */
  const correctable = useRef<string | undefined>(undefined);
  correctable.current = editable ? card?.id : undefined;
  const edit = async () => {
    if (!editable || !note) return;
    const wanted = card?.id;
    try {
      if (!Editor) {
        const { default: Loaded } = await import('../components/NoteEditor');
        setEditor(() => Loaded);
      }
      if (correctable.current === wanted) setEditing(note);
    } catch {
      toast.error('No se ha podido abrir el editor. Comprueba la conexión.');
    }
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        e.defaultPrevented ||
        e.repeat ||
        loading ||
        loadError ||
        editing ||
        target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')
      )
        return;
      // Con el foco en un botón, Espacio e Intro son suyos; las notas y deshacer siguen funcionando.
      if ((e.key === ' ' || e.key === 'Enter') && target.closest('button, a')) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!isFlipped) handleFlip();
      } else if (isFlipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleRate(parseInt(e.key));
      } else if (e.key.toLowerCase() === 'e' && !e.ctrlKey && !e.metaKey && !e.altKey && editable) {
        e.preventDefault();
        void edit();
      } else if (e.key === 'z' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        handleUndo();
      } else if (e.key === 'Escape' && isComplete) goTo(returnTo); // Con la cabecera, sale ella.
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [
    editing,
    edit,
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

  // Ya no quedan tarjetas cargadas y las últimas respuestas siguen sin enviarse.
  if (saveError && queue.length === 0 && !undoing) {
    return (
      <div className="page-state" role={online ? 'alert' : 'status'}>
        <h1 className="study-title">
          {online ? 'Faltan respuestas por enviar' : 'Hecho sin conexión'}
        </h1>
        <p>
          Tus respuestas están guardadas en este dispositivo y se enviarán solas, sin duplicarse, en
          cuanto haya conexión.
        </p>
        {online && (
          <button className="sheet-action" disabled={saving} onClick={() => void retrySave()}>
            {saving ? 'Enviando…' : 'Reintentar ahora'}
          </button>
        )}
        <button className="sheet-action" onClick={() => goTo(returnTo)}>
          {returnLabel}
        </button>
      </div>
    );
  }

  // Con tarjetas en pantalla se puede seguir aunque la lista de mazos no haya llegado.
  if (loadError || (deckError && queue.length === 0))
    return (
      <StudyLoadError
        deckId={deckId}
        title="Repaso"
        returnTo={returnTo}
        needsNetwork
        account={user?.id}
        onRetry={() => {
          void retryDecks();
          void loadNext();
        }}
      />
    );

  if (!undoing && (loading || (queue.length === 0 && saving))) {
    // La misma forma que la sesión: barra, tarjeta que ocupa el alto y botón a todo el ancho.
    return (
      <div
        className="study-session flex flex-col overflow-hidden mx-auto w-full max-w-[800px]"
        aria-busy="true"
        aria-label="Cargando repaso"
      >
        <StudyBar
          deckId={deckId}
          deckName={deck?.name}
          title="Repaso"
          onBack={() => goTo(returnTo)}
          backLabel={returnLabel}
        />
        <Skeleton className="w-full flex-1 min-h-[160px] mt-1 mb-4" />
        <Skeleton className="w-full h-14" />
        <div className="h-11 mt-2" />
      </div>
    );
  }

  if (!undoing && (isComplete || queue.length === 0)) {
    // Sin nada pendiente al entrar no hay sesión que celebrar: solo se dice que está al día.
    const studied = isComplete && (sessionStats.reviewed > 0 || undoStack.length > 0);
    const elapsed = Math.round((Date.now() - sessionStats.startTime) / 1000);
    const accuracy =
      sessionStats.reviewed > 0
        ? Math.round((sessionStats.correct / sessionStats.reviewed) * 100)
        : 0;
    const waiting = returning.length > 0;
    return (
      <SessionResult
        title={waiting ? 'Hecho por ahora' : studied ? 'Sesión completada' : 'Al día'}
        note={waiting ? returningText(returning.length, returning[0].due) : deck?.name}
        figures={
          studied
            ? [
                { label: 'Tarjetas', value: sessionStats.reviewed.toLocaleString('es-ES') },
                { label: 'Aciertos', value: `${accuracy} %` },
                {
                  label: 'Tiempo',
                  value: `${Math.floor(elapsed / 60)}:${(elapsed % 60).toString().padStart(2, '0')}`,
                },
              ]
            : []
        }
        actions={
          <>
            {nextDeck && (
              <Link
                className="btn btn-primary"
                to={`/study/${nextDeck.id}`}
                state={{ returnTo: '/' }}
                replace
              >
                <span className="session-result__next">Seguir con {nextDeck.name}</span>{' '}
                <span>{pendingCards(deckStats[nextDeck.id]).toLocaleString('es-ES')}</span>
              </Link>
            )}
            <button
              className={`btn ${nextDeck ? 'btn-secondary' : 'btn-primary'}`}
              onClick={() => goTo(returnTo)}
            >
              {returnLabel}
            </button>
            {studied && undoStack.length > 0 && (
              <button className="btn-quiet" disabled={saving} onClick={() => void handleUndo()}>
                <Undo2 size={16} aria-hidden="true" /> Deshacer la última
              </button>
            )}
          </>
        }
      />
    );
  }

  // Una tarjeta inversa enseña el dorso de la nota como pregunta: se lee en el idioma del dorso.
  const inverse = note?.noteType !== 'cloze' && card.cardOrdinal === 1;
  const cloze = note?.noteType === 'cloze';
  const listen = (
    <ListenButton
      deckId={deckId}
      html={flipped ? backHtml : frontHtml}
      side={cloze || flipped === inverse ? 'front' : 'back'}
      face={`${card.id}-${flipped}`}
    />
  );

  // Solo se frena el toque, sin cambiar el aspecto: con el teclado se puede calificar al momento.
  const tapStyle = { pointerEvents: tapsFor === flipped ? 'auto' : 'none' } as const;

  return (
    <div
      className={`fade-in study-session flex flex-col overflow-hidden mx-auto w-full ${
        reading ? 'study-session--reading max-w-5xl' : 'max-w-[800px]'
      }`}
    >
      <StudyBar
        deckId={deckId}
        deckName={deck?.name}
        title="Repaso"
        onBack={() => goTo(returnTo)}
        backLabel={returnLabel}
        compact={reading}
        end={
          <>
            {/* Con las tarjetas largas, en la fila de abajo no cabe junto a las notas. */}
            {reading && listen}
            {/* Su hueco está siempre: la cabecera no se mueve al girar. */}
            <button
              type="button"
              className="btn-quiet study-edit"
              style={editable ? tapStyle : { visibility: 'hidden' }}
              aria-label="Corregir la tarjeta"
              title="Corregir (E)"
              onClick={() => void edit()}
            >
              <Pencil size={18} aria-hidden="true" />
            </button>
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
        {/* Sin red va desde el principio: si saliera al responder, movería la tarjeta. */}
        {online
          ? saveError && 'Respuestas sin enviar: están guardadas y se reintenta solo.'
          : 'Tus respuestas se guardan en el dispositivo.'}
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
            padding: '0.25rem 0',
            width: '100%',
            ...(flipped ? undefined : tapStyle),
          }}
        >
          <FlashCard
            front={frontHtml}
            back={backHtml}
            isFlipped={flipped}
            onFlip={handleFlip}
            cardState={card.state}
            reading={reading}
            recall={note?.noteType !== 'cloze'}
          />
        </div>

        {/* Controls */}
        {reading ? (
          <div
            style={{
              // Por encima de la sombra de la tarjeta.
              position: 'relative',
              zIndex: 1,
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
                style={{
                  flex: 1,
                  minHeight: '2.75rem',
                  padding: '0 1rem',
                  fontSize: '0.95rem',
                  ...tapStyle,
                }}
                onClick={handleFlip}
              >
                Mostrar respuesta
              </button>
            ) : (
              <div className="flex min-w-0 flex-1" style={tapStyle}>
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
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition-colors ${
                undoStack.length === 0
                  ? 'text-muted-foreground/30 cursor-not-allowed'
                  : 'text-muted-foreground hover:bg-[var(--bg-card-hover)] hover:text-foreground cursor-pointer'
              }`}
            >
              <Undo2 size={16} />
            </button>
          </div>
        ) : (
          <div className="study-controls">
            {!flipped ? (
              <button
                className="btn btn-primary study-reveal"
                style={tapStyle}
                onClick={handleFlip}
              >
                Mostrar respuesta
              </button>
            ) : (
              <div style={tapStyle}>
                <RatingButtons intervals={intervals} onRate={handleRate} />
              </div>
            )}
            <div className="study-tools">
              <button
                className="btn-quiet"
                onClick={handleUndo}
                disabled={undoStack.length === 0 || saving || saveError}
              >
                <Undo2 size={16} aria-hidden="true" /> Deshacer
              </button>
              {listen}
              {flipped && (
                <button
                  className="btn-quiet"
                  style={tapStyle}
                  aria-label="Elegir otro momento para repasar esta tarjeta"
                  onClick={() => setCustomScheduleOpen(true)}
                >
                  <CalendarClock size={16} aria-hidden="true" /> Otro momento
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      {Editor && (
        <Editor
          note={editing}
          onClose={() => setEditing(null)}
          onSaved={replaceNote}
          onGone={() => {
            setEditing(null);
            toast.error(GONE_NOTE);
          }}
        />
      )}
      <CustomReviewScheduleDialog
        open={customScheduleOpen}
        onOpenChange={setCustomScheduleOpen}
        onSchedule={(minutes) => void handleCustomInterval(minutes)}
      />
    </div>
  );
}
