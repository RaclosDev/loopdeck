import {
  createElement,
  useCallback,
  useEffect,
  useRef,
  useState,
  type SetStateAction,
} from 'react';
import { CancelledError, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { studyApi } from '../services/api';
import { invalidateStudyData } from '../lib/queryInvalidation';
import type {
  DueCardDto,
  Note,
  ReviewBody,
  ReviewResult,
  StudyBatch,
  PreparedStudy,
} from '../types';
import { keepPhotos } from '../lib/preloadImages';
import { studyBatchOptions } from '../lib/studyQuery';
import { preparedStudy, previewKey } from '../lib/studyPreparation';
import { STUDY_DAY_START_HOUR } from '../lib/studyDay';
import { flushPendingReviews } from '../services/reviewSync';
import { rememberAnswer, rememberBatch, savedCards } from '../lib/savedBatch';
import { setReturningCard } from '../lib/returningCards';
import {
  OUTBOX_EVENT,
  classifyReviewError,
  dropReview,
  queueReview,
  retryDelay,
  storedReviews,
  sendOnce,
} from '../lib/reviewOutbox';

type UndoAction = { pair: DueCardDto; reviewId: string; rating: number };
/** `stored` termina cuando el repaso ya está apuntado en la cola persistente (nunca rechaza). */
type PendingReview = {
  pair: DueCardDto;
  body: ReviewBody;
  requestId: string;
  stored: Promise<void>;
};
type Waiting = { pair: DueCardDto; timer: ReturnType<typeof setTimeout> };

/** Más allá de esto la tarjeta en aprendizaje se deja al servidor en la próxima tanda. */
const MAX_REQUEUE_WAIT_MS = 6 * 60 * 60 * 1000;

const isLearning = (card: DueCardDto['card']) =>
  typeof card.state === 'string' && card.state.includes('learn');
/** Si toca estudiarla ya: las de repaso se cuentan por días, así que valen todas las de hoy. */
function isDue(card: DueCardDto['card']): boolean {
  if (card.state === 'new') return true;
  const limit = new Date();
  if (card.state === 'review') {
    if (limit.getHours() >= STUDY_DAY_START_HOUR) limit.setDate(limit.getDate() + 1);
    // Menos un milisegundo: la que vence justo al empezar el día siguiente es de mañana.
    limit.setHours(STUDY_DAY_START_HOUR, 0, 0, -1);
  }
  return new Date(card.due).getTime() <= limit.getTime();
}
/** La tanda y sus fotos, para seguir si se va la conexión. */
function keepOffline(account: string, deckId: string, batch: StudyBatch) {
  void rememberBatch(account, deckId, batch);
  void keepPhotos(batch.items.map((item) => item.note));
}
/** Cuántas veces se repite la petición de una tanda que ha cancelado otra parte de la app. */
const MAX_CANCELLED = 5;
const CONFLICT_MESSAGE = 'Esa tarjeta ya se había repasado en otro sitio; se omite.';
const REJECTED_MESSAGE = 'El servidor no ha aceptado una respuesta y se ha descartado.';

/**
 * Envía un repaso apuntado en la cola persistente y lo borra de ella cuando el servidor lo confirma
 * o lo rechaza para siempre. Los fallos recuperables (red, 5xx, sesión) se relanzan y el repaso se
 * queda guardado.
 */
async function sendReview(action: PendingReview): Promise<ReviewResult | 'conflict' | 'rejected'> {
  await action.stored;
  const { requestId } = action;
  try {
    const result = await sendOnce(requestId, () =>
      studyApi.reviewCard(action.pair.card.id, action.body),
    );
    await dropReview(requestId);
    return result;
  } catch (error) {
    const kind = classifyReviewError(error);
    if (kind === 'retry') throw error;
    await dropReview(requestId);
    return kind;
  }
}

const withEdits = (items: DueCardDto[], edited: Map<string, Note>) =>
  items.map((item) => {
    const note = edited.get(item.note.id);
    return note && (item.note.version ?? 0) < (note.version ?? 0) ? { ...item, note } : item;
  });

export function useStudySession(deckId: string | undefined, order: string, account?: string) {
  const client = useQueryClient();
  const [queue, setQueueState] = useState<DueCardDto[]>([]);
  const queueRef = useRef<DueCardDto[]>([]);
  const revealed = useRef<string | null>(null);
  const setQueue = useCallback((value: SetStateAction<DueCardDto[]>) => {
    queueRef.current = typeof value === 'function' ? value(queueRef.current) : value;
    setQueueState(queueRef.current);
  }, []);
  const [counts, setCounts] = useState({ new: 0, learning: 0, review: 0 });
  const [undoStack, setUndoStack] = useState<UndoAction[]>([]);
  const [loading, setLoading] = useState(true);
  // La tarjeta que se está recuperando al deshacer: se enseña ya, sin esperar al servidor.
  const [undoing, setUndoing] = useState<DueCardDto | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  /** El último envío falló: las respuestas están guardadas aquí y se reintenta solo. */
  const [saveError, setSaveError] = useState(false);
  const failures = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [isComplete, setIsComplete] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  const [sessionStats, setSessionStats] = useState({
    reviewed: 0,
    correct: 0,
    startTime: Date.now(),
  });
  const busy = useRef(false);
  const pending = useRef<PendingReview[]>([]);
  // Tarjetas falladas que pasan a aprendizaje/reaprendizaje y vuelven a la cola cuando vencen.
  const waiting = useRef(new Map<string, Waiting>());
  /** Las notas corregidas en esta sesión: una tanda pedida antes puede traer aún la versión anterior. */
  const edited = useRef(new Map<string, Note>());
  const releaseRef = useRef<() => void>(() => undefined);
  const loadingRef = useRef(true);
  const restored = useRef<DueCardDto | null>(null);
  const started = useRef(Date.now());
  const generation = useRef(0);
  const writeEpoch = useRef(0);
  const retryOnLeave = useRef<(() => void) | null>(null);
  const initialPreview = useRef<{ key: string; value: PreparedStudy } | null>(null);

  /** Saca de la espera las tarjetas ya vencidas que no estén en `exclude`. */
  const takeDue = useCallback((exclude: Set<string>) => {
    const ready: DueCardDto[] = [];
    for (const [id, entry] of waiting.current) {
      const remaining = new Date(entry.pair.card.due).getTime() - Date.now();
      if (remaining > 0) {
        // Un temporizador puede saltar un milisegundo antes de tiempo: se vuelve a armar.
        clearTimeout(entry.timer);
        entry.timer = setTimeout(() => releaseRef.current(), remaining);
        continue;
      }
      clearTimeout(entry.timer);
      waiting.current.delete(id);
      if (!exclude.has(id)) ready.push(entry.pair);
    }
    return ready;
  }, []);

  const releaseDue = useCallback(() => {
    // Mientras carga una tanda, las vencidas esperan: loadNext las añade al terminar.
    if (loadingRef.current) return;
    const ready = takeDue(new Set(queueRef.current.map((item) => item.card.id)));
    if (!ready.length) return;
    // La tarjeta que se está viendo no se mueve: las vencidas van justo detrás.
    setQueue((items) => [...items.slice(0, 1), ...ready, ...items.slice(1)]);
    setCounts((previous) => ({ ...previous, learning: previous.learning + ready.length }));
    setIsComplete(false);
  }, [setQueue, takeDue]);
  releaseRef.current = releaseDue;

  const requeueWhenDue = useCallback(
    (pair: DueCardDto) => {
      const { card } = pair;
      clearTimeout(waiting.current.get(card.id)?.timer);
      waiting.current.delete(card.id);
      setReturningCard(card.id, null);
      if (!isLearning(card) || card.suspended || card.buried) return;
      const due = new Date(card.due).getTime();
      const delay = Math.max(0, due - Date.now());
      if (Number.isNaN(delay) || delay > MAX_REQUEUE_WAIT_MS) return;
      const timer = setTimeout(releaseDue, delay);
      waiting.current.set(card.id, { pair, timer });
      if (deckId) setReturningCard(card.id, { account, deckId, due });
      if (delay === 0) releaseDue();
    },
    [releaseDue, account, deckId],
  );

  const clearWaiting = useCallback(() => {
    waiting.current.forEach((entry) => clearTimeout(entry.timer));
    waiting.current.clear();
  }, []);

  /** La sesión empezó con las dos tarjetas preparadas y aún no ha llegado la tanda entera. */
  const incomplete = useRef(false);
  /** Sin red, añade a la cola lo que quede de la tanda guardada en el dispositivo. */
  const addSaved = useCallback(
    async (version: number) => {
      if (!deckId || !account || navigator.onLine !== false) return;
      const saved = await savedCards(account, deckId);
      if (version !== generation.current || !saved.length) return;
      const answered = new Set(pending.current.map((action) => action.pair.card.id));
      setQueue((items) => {
        const ids = new Set(items.map((item) => item.card.id));
        return [
          ...items,
          ...withEdits(saved, edited.current).filter(
            ({ card }) => !ids.has(card.id) && !answered.has(card.id),
          ),
        ];
      });
    },
    [account, deckId, setQueue],
  );

  const fillRemaining = useCallback(
    async (version: number, epoch: number) => {
      if (!deckId) return;
      try {
        const batch = await client.fetchQuery({
          ...studyBatchOptions(deckId, account, order),
          staleTime: 0,
        });
        incomplete.current = false;
        if (account) keepOffline(account, deckId, batch);
        if (version !== generation.current || epoch !== writeEpoch.current || busy.current) return;
        setQueue((items) => {
          const ids = new Set(items.map((item) => item.card.id));
          return [
            ...items,
            ...withEdits(batch.items, edited.current).filter((item) => !ids.has(item.card.id)),
          ];
        });
        setCounts({
          new: batch.counts.newCount,
          learning: batch.counts.learningCount,
          review: batch.counts.reviewCount,
        });
      } catch {
        // The two prepared cards remain usable; the normal refill exposes failures when needed.
        await addSaved(version);
      }
    },
    [client, deckId, account, order, setQueue, addSaved],
  );

  /**
   * La tanda del servidor. Guardar algo en otra parte (la cola de repasos al terminar de enviarse) cancela
   * las que están en curso porque ya no valen: no es un fallo de red, basta con volver a pedirla.
   */
  const fetchBatch = useCallback(
    async (version: number, staleTime: number): Promise<StudyBatch> => {
      for (let attempt = 1; ; attempt++) {
        try {
          return await client.fetchQuery<StudyBatch>({
            ...studyBatchOptions(deckId!, account, order),
            staleTime,
          });
        } catch (error) {
          const again = error instanceof CancelledError && version === generation.current;
          if (!again || attempt >= MAX_CANCELLED) throw error;
        }
      }
    },
    [client, deckId, account, order],
  );

  const loadNext = useCallback(
    async (version = generation.current, allowPrepared = false) => {
      if (!deckId) return;
      loadingRef.current = true;
      setLoading(true);
      setLoadError(false);
      try {
        const key = JSON.stringify(previewKey(deckId, account, order));
        if (initialPreview.current?.key !== key) initialPreview.current = null;
        // Con respuestas de este mazo aún en la cola común, lo preparado puede ser de antes de responderlas: se
        // pide la tanda y se le quitan. No se espera a la cola: con un servidor lento serían segundos.
        const before = (account ? await storedReviews(account) : []).filter(
          (review) => !review.deckId || review.deckId === deckId,
        );
        if (version !== generation.current) return;
        const usePrepared = allowPrepared && !before.length;
        const candidate = usePrepared
          ? initialPreview.current?.value || preparedStudy(client, deckId, account, order)
          : undefined;
        const preview =
          candidate?.batch.hasMore && !candidate.batch.items.length ? undefined : candidate;
        if (preview) initialPreview.current = { key, value: preview };
        const answeredHere = async () =>
          new Set((account ? await storedReviews(account) : []).map((review) => review.cardId));
        // Las que se han enviado mientras tanto pueden venir como estaban antes; con más repeticiones ya es otra
        // vuelta de la misma tarjeta, y toca.
        const sent = new Map(before.map(({ cardId, body }) => [cardId, body.expectedReps]));
        const isOld = ({ card }: DueCardDto) =>
          sent.has(card.id) && (card.repetitions ?? 0) <= (sent.get(card.id) ?? Infinity);
        let batch: StudyBatch =
          preview?.batch ?? (await fetchBatch(version, usePrepared ? 10_000 : 0));
        // Una tarjeta con un repaso apuntado y aún sin enviar ya está respondida: no se vuelve a ver.
        let answered = await answeredHere();
        if (
          account &&
          batch.hasMore &&
          batch.items.length &&
          batch.items.every((item) => answered.has(item.card.id) || isOld(item))
        ) {
          // Toda la tanda está respondida: las siguientes no llegan hasta que se envíe. Lo hace la cola común,
          // que además avisa y renueva los recuentos.
          window.dispatchEvent(new Event(OUTBOX_EVENT));
          await flushPendingReviews(account);
          if (version !== generation.current) return;
          batch = await fetchBatch(version, 0);
          answered = await answeredHere();
        }
        if (version !== generation.current) return;
        // Si hay más que las dos preparadas, la entera se guarda al completarla (fillRemaining).
        incomplete.current = !!preview && batch.hasMore;
        if ((!preview || !batch.hasMore) && account) keepOffline(account, deckId, batch);
        if (!batch.items.length && batch.hasMore)
          throw new Error('La cola ha cambiado; vuelve a cargarla');
        if (preview)
          void client.invalidateQueries({
            queryKey: previewKey(deckId, account, order),
            refetchType: 'none',
          });
        void client.invalidateQueries({
          queryKey: ['studyBatch', deckId, account, order],
          refetchType: 'none',
        });
        const fresh = withEdits(batch.items, edited.current).filter(
          (item) => !answered.has(item.card.id) && !isOld(item),
        );
        if (!fresh.length && batch.hasMore && batch.items.length)
          throw new Error('La cola ha cambiado; vuelve a cargarla');
        const fetched = restored.current
          ? [
              restored.current,
              ...fresh.filter((item) => item.card.id !== restored.current?.card.id),
            ]
          : fresh;
        restored.current = null;
        // Las falladas que ya vencieron no se pierden si la tanda del servidor no las trae.
        const due = takeDue(new Set(fetched.map((item) => item.card.id)));
        const items = due.length ? [...fetched.slice(0, 1), ...due, ...fetched.slice(1)] : fetched;
        setQueue(items);
        revealed.current = null;
        setIsFlipped(false);
        const gone = batch.items.filter(
          (item) => !fresh.some(({ card }) => card.id === item.card.id),
        );
        const left = (total: number, matches: (state: string) => boolean) =>
          Math.max(0, total - gone.filter(({ card }) => matches(card.state)).length);
        setCounts({
          new: left(batch.counts.newCount, (state) => state === 'new'),
          learning: left(batch.counts.learningCount, (state) => state.includes('learn')),
          review: left(batch.counts.reviewCount, (state) => state === 'review'),
        });
        setIsComplete(items.length === 0);
        started.current = Date.now();
        if (preview && batch.hasMore) void fillRemaining(version, writeEpoch.current);
      } catch {
        // Sin red se sigue con la tanda guardada en el dispositivo; con red, un fallo es un fallo.
        const offline =
          account && navigator.onLine === false ? await savedCards(account, deckId) : [];
        if (version !== generation.current) return;
        const back = restored.current;
        if (!offline.length && !(back && navigator.onLine === false)) return setLoadError(true);
        // La que se acaba de deshacer va la primera, esté o no en la tanda guardada.
        const items = withEdits(
          back ? [back, ...offline.filter(({ card }) => card.id !== back.card.id)] : offline,
          edited.current,
        );
        const count = (matches: (state: string) => boolean) =>
          items.filter(({ card }) => matches(card.state)).length;
        setQueue(items);
        revealed.current = null;
        restored.current = null;
        setIsFlipped(false);
        setCounts({
          new: count((state) => state === 'new'),
          learning: count((state) => state.includes('learn')),
          review: count((state) => state === 'review'),
        });
        setIsComplete(false);
        started.current = Date.now();
      } finally {
        if (version === generation.current) {
          loadingRef.current = false;
          setLoading(false);
        }
      }
    },
    [deckId, order, account, client, fetchBatch, fillRemaining, takeDue],
  );

  useEffect(() => {
    const version = ++generation.current;
    pending.current = [];
    clearWaiting();
    revealed.current = null;
    retryOnLeave.current = null;
    failures.current = 0;
    clearTimeout(retryTimer.current);
    restored.current = null;
    writeEpoch.current++;
    busy.current = false;
    setSaving(false);
    setSaveError(false);
    setUndoStack([]);
    setIsFlipped(false);
    setIsComplete(false);
    setSessionStats({ reviewed: 0, correct: 0, startTime: Date.now() });
    void loadNext(version, true);
    return () => {
      generation.current++;
      clearWaiting();
      clearTimeout(retryTimer.current);
      retryOnLeave.current?.();
    };
  }, [loadNext, clearWaiting]);

  const flushReviews = async () => {
    if (busy.current) return;
    const actions = pending.current;
    const version = generation.current;
    busy.current = true;
    clearTimeout(retryTimer.current);
    setSaving(true);
    retryOnLeave.current = null;
    // Los recuentos de los mazos solo se ven al acabar: pedirlos tras cada respuesta doblaba las peticiones.
    const renewCounts = () =>
      void invalidateStudyData(client, deckId, {
        quiet: version === generation.current && queueRef.current.length > 0,
      });
    try {
      await client.cancelQueries({ queryKey: ['studyBatch', deckId, account, order] });
      while (actions.length) {
        const action = actions[0];
        const result = await sendReview(action);
        if (result === 'conflict' || result === 'rejected') {
          // Otra pestaña o dispositivo ya la repasó, o el servidor no la aceptará nunca:
          // reintentarla no sirve, se descarta.
          actions.shift();
          renewCounts();
          if (version === generation.current)
            toast(result === 'conflict' ? CONFLICT_MESSAGE : REJECTED_MESSAGE);
          continue;
        }
        actions.shift();
        renewCounts();
        if (version !== generation.current) continue;
        // Con los plazos que tendrá ahora, no los de antes del repaso. Si un servidor anterior no los
        // manda, los botones los dejan en blanco: mejor que anunciar uno que no se va a cumplir.
        if (result?.card)
          requeueWhenDue({
            ...action.pair,
            card: result.card,
            intervals: result.intervals ?? {},
          });
        setUndoStack((stack) => [
          ...stack,
          { pair: action.pair, reviewId: result.reviewId, rating: action.body.rating },
        ]);
        setSessionStats((stats) => ({
          ...stats,
          reviewed: stats.reviewed + 1,
          correct: stats.correct + Number(action.body.rating >= 3),
        }));
      }
      if (version === generation.current) {
        failures.current = 0;
        setSaveError(false);
        if (!queueRef.current.length) await loadNext(version);
        // Responder cancela la petición de la tanda entera: se repite, y así queda también guardada.
        else if (incomplete.current) void fillRemaining(version, writeEpoch.current);
      }
    } catch {
      // Se puede seguir estudiando: la respuesta está guardada y se reintenta sola.
      if (version === generation.current) {
        setSaveError(true);
        if (incomplete.current || !queueRef.current.length) await addSaved(version);
        retryOnLeave.current = () => void handOver();
        retryTimer.current = setTimeout(
          () => void flushRef.current(),
          retryDelay(failures.current++),
        );
      } else {
        void handOver();
      }
    } finally {
      if (version === generation.current) {
        busy.current = false;
        setSaving(false);
      }
    }
    // Al salir de la pantalla, los repasos guardados pasan a la cola común, que sigue reintentando. Si
    // no se han podido guardar (navegador sin IndexedDB), se ofrece reintentarlo a mano.
    async function handOver() {
      const stored = account ? await storedReviews(account) : [];
      const ids = new Set(stored.map((review) => review.requestId));
      if (actions.every((action) => ids.has(action.requestId)))
        window.dispatchEvent(new Event(OUTBOX_EVENT));
      else offerRetry();
    }
    function offerRetry() {
      toast(
        (notification) =>
          createElement(
            'button',
            {
              onClick: () => {
                toast.dismiss(notification.id);
                void retryDetached();
              },
            },
            'Hay repasos sin confirmar. Reintentar guardado',
          ),
        { duration: Infinity },
      );
    }
    async function retryDetached() {
      try {
        while (actions.length) {
          const action = actions[0];
          const result = await sendReview(action);
          if (result === 'conflict') toast(CONFLICT_MESSAGE);
          else if (result === 'rejected') toast(REJECTED_MESSAGE);
          actions.shift();
          void invalidateStudyData(client, deckId);
        }
      } catch {
        offerRetry();
      }
    }
  };

  // Al volver la red se reintenta ya, sin esperar al siguiente turno.
  const flushRef = useRef(flushReviews);
  flushRef.current = flushReviews;
  useEffect(() => {
    const retry = () => {
      failures.current = 0;
      if (pending.current.length && !busy.current) void flushRef.current();
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);

  const handleRate = (rating: number, customIntervalMinutes?: number) => {
    const pair = queueRef.current[0];
    if (
      loading ||
      loadError ||
      (busy.current && !pending.current.length) ||
      !pair ||
      revealed.current !== pair.card.id
    )
      return Promise.resolve();
    revealed.current = null;
    const requestId = crypto.randomUUID();
    const body: ReviewBody = {
      rating,
      timeTakenMs: Math.min(2_147_483_647, Date.now() - started.current),
      requestId,
      reviewedAt: new Date().toISOString(),
      ...(typeof pair.card.repetitions === 'number' ? { expectedReps: pair.card.repetitions } : {}),
      ...(customIntervalMinutes ? { customIntervalMinutes } : {}),
    };
    // Se apunta en la cola persistente antes de enviarlo: si se recarga la página, no se pierde.
    const stored = account
      ? queueReview({ requestId, account, deckId, cardId: pair.card.id, body })
      : Promise.resolve();
    pending.current.push({ pair, body, requestId, stored });
    if (account && deckId) void rememberAnswer(account, deckId, pair.card);
    writeEpoch.current++;
    const state = pair.card.state;
    setCounts((previous) => {
      const key = state === 'new' ? 'new' : state.includes('learn') ? 'learning' : 'review';
      return { ...previous, [key]: Math.max(0, previous[key] - 1) };
    });
    setIsFlipped(false);
    setQueue((items) => items.slice(1));
    started.current = Date.now();
    return flushReviews();
  };

  const handleUndo = async () => {
    const action = undoStack[undoStack.length - 1];
    if (!action || busy.current || pending.current.length) return;
    busy.current = true;
    writeEpoch.current++;
    loadingRef.current = true;
    setLoading(true);
    setSaving(true);
    setUndoing(action.pair);
    const version = generation.current;
    try {
      await client.cancelQueries({ queryKey: ['studyBatch', deckId, account, order] });
      if (version !== generation.current) return;
      const result = await studyApi.restoreCard(
        action.pair.card.id,
        action.pair.card,
        action.reviewId,
      );
      if (account && deckId) void rememberAnswer(account, deckId, action.pair.card, false);
      void invalidateStudyData(client, deckId);
      if (version !== generation.current) return;
      clearTimeout(waiting.current.get(action.pair.card.id)?.timer);
      waiting.current.delete(action.pair.card.id);
      setReturningCard(action.pair.card.id, null);
      setUndoStack((stack) => stack.slice(0, -1));
      setSessionStats((stats) => ({
        ...stats,
        reviewed: Math.max(0, stats.reviewed - 1),
        correct: Math.max(0, stats.correct - Number(action.rating >= 3)),
      }));
      setQueue([]);
      restored.current =
        !result.alreadyUndone && !result.card.suspended && !result.card.buried && isDue(result.card)
          ? withEdits([{ ...action.pair, card: result.card }], edited.current)[0]
          : null;
      setIsComplete(false);
      setLoadError(false);
      setIsFlipped(false);
      started.current = Date.now();
      await loadNext(version);
    } catch {
      if (version === generation.current)
        toast.error('No se pudo deshacer. Puedes reintentarlo sin duplicar la acción.');
    } finally {
      if (version === generation.current) {
        busy.current = false;
        loadingRef.current = false;
        setSaving(false);
        setLoading(false);
        setUndoing(null);
      }
    }
  };

  /** Pone la nota corregida en todas las copias que guarda la sesión, también las de deshacer. */
  const replaceNote = (note: Note) => {
    edited.current.set(note.id, note);
    const fix = (pair: DueCardDto) => (pair.note.id === note.id ? { ...pair, note } : pair);
    setQueue((items) => items.map(fix));
    setUndoStack((stack) => stack.map((action) => ({ ...action, pair: fix(action.pair) })));
    for (const action of pending.current) action.pair = fix(action.pair);
    for (const entry of waiting.current.values()) entry.pair = fix(entry.pair);
    if (restored.current) restored.current = fix(restored.current);
    void invalidateStudyData(client, deckId);
  };

  return {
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
    retrySave: flushReviews,
    handleCustomInterval: (minutes: number) => handleRate(3, minutes),
    handleUndo,
    replaceNote,
    handleFlip: () => {
      if (!loading && (!busy.current || pending.current.length > 0) && queueRef.current[0]) {
        revealed.current = queueRef.current[0].card.id;
        setIsFlipped(true);
      }
    },
  };
}
