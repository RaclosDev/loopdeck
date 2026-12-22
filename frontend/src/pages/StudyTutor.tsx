import { limitTutorContext, MAX_TUTOR_CONTEXT } from '../lib/tutorContext';
import { StudyLoading } from '../components/StudyLoading';
import { StudyBar } from '../components/StudyBar';
import AiReportDialog from '../components/AiReportDialog';
import { noteSides } from '../lib/noteFields';
import StudyLoadError from '../components/StudyLoadError';
import toast from 'react-hot-toast';
import { useState, useEffect, useMemo, useRef, FormEvent } from 'react';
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

  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'ai',
      text: '¡Hola! Soy tu Tutor IA. He leído las tarjetas de este mazo. ¿En qué concepto quieres que te ayude o profundice?',
    },
  ]);
  /** Posición del mensaje que se está denunciando. */
  const [reporting, setReporting] = useState<number | null>(null);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  // La conversación solo vive aquí: una recarga por versión nueva espera a que se salga.
  useUnsavedWork(messages.length > 1);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pendingChat = useRef<AbortController | null>(null);

  // Al salir de la pantalla no queda una consulta a la IA esperando una respuesta que nadie verá.
  useEffect(() => () => pendingChat.current?.abort(), []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages.length, isTyping]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isTyping) return;

    const userMessage = input.trim();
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
      toast.error('Error al comunicar con la IA');
      setMessages((prev) => [
        ...prev,
        { role: 'ai', text: 'Lo siento, hubo un error al conectar con el servidor de IA.' },
      ]);
    } finally {
      if (pendingChat.current === controller) pendingChat.current = null;
      setIsTyping(false);
    }
  };

  const handleCancel = () => pendingChat.current?.abort();

  if (study.loadError) return <StudyLoadError deckId={deckId} onRetry={study.retry} />;

  if (!ready) {
    return <StudyLoading deckId={deckId} title="Tutor IA" shape="chat" />;
  }

  return (
    <div className="study-container tutor-session">
      <StudyBar deckId={deckId} title="Tutor IA" onBack={returnToDeck} />

      {/* Un registro: el lector de pantalla lee cada mensaje nuevo sin interrumpir. */}
      <div className="tutor-log" role="log" aria-label="Conversación con el tutor">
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
            La IA está escribiendo…
            <button type="button" className="btn btn-secondary" onClick={handleCancel}>
              Cancelar
            </button>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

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
        <form onSubmit={handleSend}>
          <input
            type="text"
            className="input-field"
            autoComplete="off"
            aria-label="Pregunta al tutor IA"
            placeholder="Pregunta a la IA sobre este mazo…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={!input.trim() || isTyping}>
            Enviar
          </button>
        </form>
      </div>
    </div>
  );
}

export default StudyTutor;
