import type { TutorTurn } from '../types';

/** Máximo de caracteres de contexto que acepta el backend (AiController). */
export const MAX_TUTOR_CONTEXT = 50_000;

const TRUNCATED_SUFFIX = '... (contexto truncado)';

/**
 * Recorta el contexto para que, con el aviso de recorte incluido, nunca pase del máximo. Con `partial`
 * el mazo tiene más tarjetas que las que trae `context`, y el aviso va aunque no haya que recortar.
 */
export function limitTutorContext(context: string, partial = false): string {
  if (partial && context.length + TRUNCATED_SUFFIX.length <= MAX_TUTOR_CONTEXT)
    return context + TRUNCATED_SUFFIX;
  if (!partial && context.length <= MAX_TUTOR_CONTEXT) return context;
  let end = MAX_TUTOR_CONTEXT - TRUNCATED_SUFFIX.length;
  // No cortar un par sustituto por la mitad: dejaría un carácter suelto e inválido.
  const last = context.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end--;
  return context.substring(0, end) + TRUNCATED_SUFFIX;
}

/** Máximo de caracteres de una pregunta (AiController). */
export const MAX_TUTOR_QUESTION = 2000;

/** Lo que se vuelve a mandar de la conversación: menos que los topes de AiController (12 y 16.000). */
const MAX_TURNS = 10;
const MAX_TURN_LENGTH = 1500;

/** El final de un texto, medido como lo mide el servidor y sin partir un emoji por la mitad. */
const ending = (text: string) => text.slice(-MAX_TURN_LENGTH).replace(/^[\udc00-\udfff]/, '');

export interface TutorMessage {
  role: 'user' | 'ai';
  text: string;
  /** La ha escrito la IA, no la app: se puede denunciar. */
  generated?: boolean;
  reported?: boolean;
  /** Ya se ha guardado como tarjeta. */
  saved?: boolean;
  /** Aviso de que la pregunta de encima se ha quedado sin respuesta. */
  failed?: boolean;
}

/**
 * Las últimas preguntas con su respuesta, para que el tutor sepa a qué se le contesta. De un texto
 * largo va el final, que es donde suele estar lo que se pregunta; lo que falló o se canceló no va.
 */
export function tutorHistory(messages: TutorMessage[]): TutorTurn[] {
  return messages
    .flatMap((message, i) => {
      const question = messages[i - 1];
      if (!message.generated || question?.role !== 'user') return [];
      return [question, message].map(({ role, text }) => ({
        fromTutor: role === 'ai',
        text: ending(text),
      }));
    })
    .slice(-MAX_TURNS);
}
