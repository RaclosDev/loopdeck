import { limitTutorContext } from '../lib/tutorContext';
import { StudyLoading } from '../components/StudyLoading';
import { StudyBar } from '../components/StudyBar';
import { noteSides } from '../lib/noteFields';
import StudyLoadError from '../components/StudyLoadError';
import toast from 'react-hot-toast';
import { useState, useEffect, useRef, FormEvent } from 'react';
import { isCancel } from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
import { aiApi } from '../services/api';
import { useDeckStudyLoader } from '../hooks/useDeckStudyData';
import { marked } from 'marked';
import { Deck } from '../types';
import { htmlToText, sanitizeHtml } from '../lib/utils';
import { useUnsavedWork } from '../lib/reloadGuard';
import { useReturnToDeck } from '../utils/returnToDeck';

interface Message {
  role: 'user' | 'ai';
  text: string;
}

function StudyTutor() {
  const { deckId } = useParams<{ deckId: string }>();
  const navigate = useNavigate();
  const returnToDeck = useReturnToDeck(deckId);
  const loadStudyData = useDeckStudyLoader();

  const [, setDeck] = useState<Deck | null>(null);
  const [contextString, setContextString] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'ai',
      text: '¡Hola! Soy tu Tutor IA. He leído las tarjetas de este mazo. ¿En qué concepto quieres que te ayude o profundice?',
    },
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  // La conversación solo vive aquí: una recarga por versión nueva espera a que se salga.
  useUnsavedWork(messages.length > 1);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pendingChat = useRef<AbortController | null>(null);

  // Al salir de la pantalla no queda una consulta a la IA esperando una respuesta que nadie verá.
  useEffect(() => () => pendingChat.current?.abort(), []);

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

        // Build the context string
        let context = `Mazo: ${d.name}\n\n`;
        [...allNotes].reverse().forEach((n) => {
          const sides = noteSides(n);
          const front = htmlToText(sides.front);
          const back = htmlToText(sides.back);
          context += `Pregunta: ${front}\nRespuesta: ${back}\n\n`;
        });

        // El backend rechaza más de 50.000 caracteres: el recorte cuenta también el aviso final.
        setContextString(limitTutorContext(context));
      } catch {
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [deckId, navigate, reloadKey, loadStudyData]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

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
      setMessages((prev) => [...prev, { role: 'ai', text: res.response }]);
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

  if (loadError)
    return <StudyLoadError deckId={deckId} onRetry={() => setReloadKey((key) => key + 1)} />;

  if (loading) {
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
              <div
                className="flashcard-content"
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(marked.parse(msg.text) as string) }}
              />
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
