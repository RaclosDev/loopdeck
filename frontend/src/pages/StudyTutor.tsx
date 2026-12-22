import { ArrowUp } from 'lucide-react';
import { limitTutorContext, MAX_TUTOR_CONTEXT } from '../lib/tutorContext';
import { StudyLoading } from '../components/StudyLoading';
import { StudyBar } from '../components/StudyBar';
import AiReportDialog from '../components/AiReportDialog';
import { noteSides } from '../lib/noteFields';
import StudyLoadError from '../components/StudyLoadError';
import { useState, useEffect, useMemo, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { isCancel } from 'axios';
import { useParams } from 'react-router-dom';
import { aiApi } from '../services/api';
import { useStudyNotes } from '../hooks/useStudyNotes';
import { marked } from 'marked';
import type { StudyNote } from '../types';
import { htmlToText, sanitizeHtml } from '../lib/utils';
import { useUnsavedWork } from '../lib/reloadGuard';
import { useReturnToDeck } from '../utils/returnToDeck';

interface Message {
  role: 'user' | 'ai';
  text: string;
  /** La ha escrito la IA, no la app: se puede denunciar. */
  generated?: boolean;
  reported?: boolean;
}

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

  const [messages, setMessages] = useState<Message[]>([]);
  /** Posición del mensaje que se está denunciando. */
  const [reporting, setReporting] = useState<number | null>(null);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  // La conversación solo vive aquí: una recarga por versión nueva espera a que se salga.
  useUnsavedWork(messages.length > 0);
  const logRef = useRef<HTMLDivElement>(null);
  const pendingChat = useRef<AbortController | null>(null);

  // Al salir de la pantalla no queda una consulta a la IA esperando una respuesta que nadie verá.
  useEffect(() => () => pendingChat.current?.abort(), []);

  // Se desplaza la conversación, nunca la página: la cabecera y el campo no se mueven de su sitio.
  useEffect(() => {
    const log = logRef.current;
    log?.scrollTo({ top: log.scrollHeight, behavior: 'smooth' });
  }, [messages.length, isTyping]);

  const send = async (userMessage: string) => {
    if (!userMessage || isTyping) return;
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: userMessage }]);
    setIsTyping(true);
    const controller = new AbortController();
    pendingChat.current = controller;

    try {
      const res = await aiApi.chat(userMessage, contextString, controller.signal);
      setMessages((prev) => [...prev, { role: 'ai', text: res.response, generated: true }]);
    } catch (error) {
      if (isCancel(error)) {
        setMessages((prev) => [...prev, { role: 'ai', text: 'Has cancelado la consulta.' }]);
        return;
      }
      setMessages((prev) => [
        ...prev,
        { role: 'ai', text: 'No he podido responder. Inténtalo de nuevo.' },
      ]);
    } finally {
      if (pendingChat.current === controller) pendingChat.current = null;
      setIsTyping(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send(input.trim());
  };
  // Intro envía y Mayús+Intro baja de línea. Al componer (acentos, otros alfabetos) Intro es del teclado.
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    void send(input.trim());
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
                    __html: sanitizeHtml(marked.parse(msg.text) as string),
                  }}
                />
                {msg.generated && (
                  <button
                    type="button"
                    className="tutor-report"
                    disabled={msg.reported}
                    onClick={() => setReporting(idx)}
                  >
                    {msg.reported ? 'Respuesta denunciada' : 'Denunciar respuesta'}
                  </button>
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

      <div className="tutor-form">
        <form onSubmit={handleSubmit}>
          <textarea
            rows={1}
            className="input-field"
            enterKeyHint="send"
            autoComplete="off"
            aria-label="Pregunta al tutor IA"
            placeholder="Pregunta sobre este mazo"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <button
            type="submit"
            className="btn btn-primary tutor-send"
            aria-label="Enviar"
            disabled={!input.trim() || isTyping}
          >
            <ArrowUp size={20} aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}

export default StudyTutor;
