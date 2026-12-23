import { ArrowUp } from 'lucide-react';
import {
  limitTutorContext,
  MAX_TUTOR_CONTEXT,
  MAX_TUTOR_QUESTION,
  tutorHistory,
  type TutorMessage,
} from '../lib/tutorContext';
import { errorMessage } from '../lib/errorMessage';
import { StudyLoading } from '../components/StudyLoading';
import { StudyBar } from '../components/StudyBar';
import type NoteEditor from '../components/NoteEditor';
import toast from 'react-hot-toast';
import AiReportDialog from '../components/AiReportDialog';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateStudyData } from '../lib/queryInvalidation';
import { noteSides } from '../lib/noteFields';
import StudyLoadError from '../components/StudyLoadError';
import {
  type ComponentProps,
  type ComponentType,
  useState,
  useEffect,
  useMemo,
  useRef,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { isCancel } from 'axios';
import { useParams } from 'react-router-dom';
import { aiApi } from '../services/api';
import { useStudyNotes } from '../hooks/useStudyNotes';
import { replyAsCard, replyHtml } from '../lib/tutorReply';
import type { Note, StudyNote } from '../types';
import { htmlToText } from '../lib/utils';
import { useUnsavedWork } from '../lib/reloadGuard';
import { useReturnToDeck } from '../utils/returnToDeck';

const noteContext = (note: StudyNote) => {
  const sides = noteSides(note);
  return `Pregunta: ${htmlToText(sides.front)}\nRespuesta: ${htmlToText(sides.back)}\n\n`;
};
const deckContext = (name: string, notes: StudyNote[]) =>
  `Mazo: ${name}\n\n${notes.map(noteContext).join('')}`;

/** Con muchas fotos y poco texto, el contexto no se llenaría nunca y se bajaría el mazo entero. */
const MAX_CHUNKS = 5;
/** Si ya no cabe más en lo que se le puede mandar a la IA. */
const fillsContext = (notes: StudyNote[], chunks: number) =>
  chunks >= MAX_CHUNKS ||
  notes.reduce((length, note) => length + noteContext(note).length, 0) >= MAX_TUTOR_CONTEXT;

const SUGGESTIONS = ['Resume el mazo', 'Hazme una pregunta', 'Explícame lo más difícil'];

function StudyTutor() {
  const { deckId = '' } = useParams<{ deckId: string }>();
  const returnToDeck = useReturnToDeck(deckId);
  const study = useStudyNotes(deckId, 'oldest', { enough: fillsContext });
  const { deck, notes, chunks, hasMore } = study;
  const filled = useMemo(() => fillsContext(notes, chunks), [notes, chunks]);
  // Si falla un tramo que no es el primero, el tutor trabaja con las tarjetas que ya tiene. Una vez
  // abierto, lo que llegue después solo amplía el contexto.
  const [open, setOpen] = useState(false);
  const ready = !!deck && (open || !hasMore || filled || study.moreFailed);
  useEffect(() => setOpen(ready), [ready]);
  const contextString = useMemo(
    () => (deck ? limitTutorContext(deckContext(deck.name, notes), hasMore) : ''),
    [deck, notes, hasMore],
  );

  const [messages, setMessages] = useState<TutorMessage[]>([]);
  /** Posición del mensaje que se está denunciando. */
  const [reporting, setReporting] = useState<number | null>(null);
  /** La tarjeta que se está haciendo con una respuesta: qué mensaje es y lo que lleva escrito. */
  const [card, setCard] = useState<{ index: number; note: Note } | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [Editor, setEditor] = useState<ComponentType<ComponentProps<typeof NoteEditor>> | null>(
    null,
  );
  const client = useQueryClient();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  // La conversación solo vive aquí: una recarga por versión nueva espera a que se salga.
  useUnsavedWork(messages.length > 0);
  const logRef = useRef<HTMLDivElement>(null);
  const pendingChat = useRef<AbortController | null>(null);

  // Al salir de la pantalla no queda una consulta a la IA esperando una respuesta que nadie verá.
  useEffect(() => () => pendingChat.current?.abort(), []);

  // Se desplaza la conversación, nunca la página: la cabecera y el campo no se mueven de su sitio.
  // Una respuesta se enseña desde su principio: si es larga, por el final habría que subir a buscarlo.
  useEffect(() => {
    const log = logRef.current;
    const last = log?.lastElementChild;
    if (!log || !last) return;
    const offset = last.getBoundingClientRect().top - log.getBoundingClientRect().top;
    const top = isTyping ? log.scrollHeight : log.scrollTop + offset - 12;
    log.scrollTo({ top, behavior: 'smooth' });
  }, [messages.length, isTyping]);

  const tooLong = input.trim().length > MAX_TUTOR_QUESTION;

  /** `earlier`: la conversación sobre la que se pregunta; al reintentar, sin el intento fallido. */
  const send = async (userMessage: string, earlier = messages) => {
    if (!userMessage || isTyping || userMessage.length > MAX_TUTOR_QUESTION) return;
    setMessages([...earlier, { role: 'user', text: userMessage }]);
    setIsTyping(true);
    const controller = new AbortController();
    pendingChat.current = controller;

    try {
      const res = await aiApi.chat(
        { prompt: userMessage, context: contextString, history: tutorHistory(earlier) },
        controller.signal,
      );
      setMessages((prev) => [...prev, { role: 'ai', text: res.response, generated: true }]);
    } catch (error) {
      if (isCancel(error)) {
        setMessages((prev) => [
          ...prev,
          { role: 'ai', text: 'Has cancelado la consulta.', failed: true },
        ]);
        return;
      }
      setMessages((prev) => [
        ...prev,
        { role: 'ai', text: errorMessage(error, 'No he podido responder.'), failed: true },
      ]);
    } finally {
      if (pendingChat.current === controller) pendingChat.current = null;
      setIsTyping(false);
    }
  };

  const retry = () => {
    // El botón desaparece al pulsarlo: sin esto, el foco se perdería.
    inputRef.current?.focus({ preventScroll: true });
    void send(messages[messages.length - 2].text, messages.slice(0, -2));
  };

  const makeCard = async (index: number) => {
    if (messages[index].saved) return;
    try {
      const { default: Loaded } = await import('../components/NoteEditor');
      setEditor(() => Loaded);
    } catch {
      // A mano y no con `lazy`: si no se puede descargar, la app se recargaría y se perdería el chat.
      toast.error('No se ha podido abrir el editor. Comprueba la conexión.');
      return;
    }
    const question = messages[index - 1]?.text ?? '';
    // «Hazme una pregunta» no sirve de frente: se deja en blanco para escribirlo.
    const front = document.createElement('div');
    front.textContent = SUGGESTIONS.includes(question) ? '' : question;
    const fieldsJson = JSON.stringify({
      front: front.innerHTML.replace(/\n/g, '<br>'),
      back: replyAsCard(messages[index].text),
    });
    setCard({ index, note: { id: '', deckId, noteType: 'basic', fieldsJson, tags: '' } as Note });
    setCardOpen(true);
  };
  const cardSaved = () => {
    setMessages((prev) =>
      prev.map((item, idx) => (idx === card?.index ? { ...item, saved: true } : item)),
    );
    void invalidateStudyData(client, deckId);
  };

  const ask = () => {
    if (isTyping || tooLong) return;
    setInput('');
    void send(input.trim());
  };
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    ask();
  };
  // Intro envía y Mayús+Intro baja de línea. Al componer (acentos, otros alfabetos) Intro es del teclado.
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    ask();
  };

  const handleCancel = () => pendingChat.current?.abort();

  if (study.loadError)
    return <StudyLoadError deckId={deckId} title="Tutor IA" onRetry={study.retry} />;

  if (!ready) {
    return <StudyLoading deckId={deckId} title="Tutor IA" shape="chat" />;
  }

  return (
    <div className={`study-container tutor-session${messages.length === 0 ? ' is-empty' : ''}`}>
      <StudyBar deckId={deckId} title="Tutor IA" onBack={returnToDeck} />

      {/* Un registro: el lector de pantalla lee cada mensaje nuevo sin interrumpir. */}
      <div ref={logRef} className="tutor-log" role="log" aria-label="Conversación con el tutor">
        {messages.map((msg, idx) => (
          <div key={idx} className={`tutor-message tutor-message--${msg.role}`}>
            <span className="sr-only">{msg.role === 'ai' ? 'Tutor: ' : 'Tú: '}</span>
            {msg.role === 'ai' ? (
              <>
                <div
                  className="flashcard-content"
                  dangerouslySetInnerHTML={{
                    __html: replyHtml(msg.text),
                  }}
                />
                {msg.failed && idx === messages.length - 1 && (
                  <button type="button" className="tutor-report" onClick={retry}>
                    Reintentar
                  </button>
                )}
                {msg.generated && (
                  <div className="tutor-actions">
                    <button
                      type="button"
                      className="tutor-report"
                      // Sin `disabled`: al cerrar el editor el foco vuelve aquí.
                      aria-disabled={msg.saved}
                      onClick={() => void makeCard(idx)}
                    >
                      {msg.saved ? 'Tarjeta guardada' : 'Guardar como tarjeta'}
                    </button>
                    <button
                      type="button"
                      className="tutor-report"
                      disabled={msg.reported}
                      onClick={() => setReporting(idx)}
                    >
                      {msg.reported ? 'Respuesta denunciada' : 'Denunciar respuesta'}
                    </button>
                  </div>
                )}
              </>
            ) : (
              msg.text
            )}
          </div>
        ))}
        {isTyping && (
          <div className="tutor-typing">
            Escribiendo…
            <button type="button" className="btn btn-secondary" onClick={handleCancel}>
              Cancelar
            </button>
          </div>
        )}
      </div>
      {messages.length === 0 && (
        <div className="tutor-ideas">
          {SUGGESTIONS.map((text) => (
            <button
              key={text}
              type="button"
              className="sheet-action"
              onClick={() => void send(text)}
            >
              {text}
            </button>
          ))}
        </div>
      )}

      <AiReportDialog
        message={reporting === null ? null : messages[reporting].text}
        onClose={() => setReporting(null)}
        onReported={() => {
          setMessages((prev) =>
            prev.map((item, idx) => (idx === reporting ? { ...item, reported: true } : item)),
          );
          setReporting(null);
        }}
      />

      {card && Editor && (
        <Editor
          note={cardOpen ? card.note : null}
          onClose={() => setCardOpen(false)}
          onSaved={cardSaved}
        />
      )}

      <div className="tutor-form">
        <form onSubmit={handleSubmit}>
          <textarea
            ref={inputRef}
            rows={1}
            className="input-field"
            enterKeyHint="send"
            autoComplete="off"
            aria-label="Pregunta al tutor IA"
            placeholder="Pregunta sobre este mazo"
            aria-invalid={tooLong || undefined}
            aria-describedby={tooLong ? 'tutor-too-long' : undefined}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <button
            type="submit"
            className="btn btn-primary tutor-send"
            aria-label="Enviar"
            disabled={!input.trim() || isTyping || tooLong}
          >
            <ArrowUp size={20} aria-hidden="true" />
          </button>
        </form>
        {tooLong && (
          <p id="tutor-too-long" className="tutor-limit" role="alert">
            La pregunta es demasiado larga: como máximo 2.000 caracteres.
          </p>
        )}
      </div>
    </div>
  );
}

export default StudyTutor;
