import { updateSavedNote } from '../lib/savedBatch';
import {
  Deck,
  DeckStats,
  StudyActivity,
  NotePage,
  StudyNotesChunk,
  StudyBatch,
  PreparedStudy,
  Card,
  Note,
  DeckCreateBody,
  DeckUpdateBody,
  NoteCreateBody,
  NoteUpdateBody,
  ReviewBody,
  ReviewResult,
  ImportNoteBody,
  TemplateDeck,
  AiChatResponse,
  AiDefinitionResponse,
  AiChatPayload,
  AiMassDefinePayload,
} from '../types';

import api, { SLOW_REQUEST_TIMEOUT_MS } from '../api/client';
import { createPasskey, deviceName, type BrowserOptions } from '../lib/webauthn';
import { markDeviceHasPasskey } from '../lib/passkeyDevice';

/** Con la misma clave, el servidor devuelve lo que ya creó en vez de crearlo otra vez. */
const idempotent = (key?: string) => ({
  headers: key ? { 'Idempotency-Key': key } : undefined,
});

export const decksApi = {
  getAll: async (): Promise<Deck[]> => {
    const res = await api.get('/decks');
    return res.data;
  },
  create: async (data: DeckCreateBody, requestKey?: string): Promise<Deck> => {
    const res = await api.post('/decks', data, idempotent(requestKey));
    return res.data;
  },
  update: async (id: string, data: DeckUpdateBody): Promise<Deck> => {
    const res = await api.put(`/decks/${id}`, data);
    return res.data;
  },
  /** `limit` nulo: sin límite. */
  limitNewCards: async (id: string, limit: number | null): Promise<Deck> => {
    const res = await api.put<Deck>(`/decks/${id}/new-per-day`, { limit });
    return res.data;
  },
  delete: async (id: string): Promise<void> => {
    await api.delete(`/decks/${id}`);
  },
  uploadDocument: async (id: string, file: File): Promise<{ hasDocument: boolean }> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await api.post<{ hasDocument: boolean }>(`/decks/${id}/document`, formData, {
      timeout: SLOW_REQUEST_TIMEOUT_MS,
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return res.data;
  },
  hasDocument: async (id: string): Promise<{ hasDocument: boolean }> => {
    const res = await api.get(`/decks/${id}/document/info`);
    return res.data;
  },
  deleteDocument: async (id: string): Promise<void> => {
    await api.delete(`/decks/${id}/document`);
  },
  downloadDocument: async (id: string): Promise<Blob> => {
    const res = await api.get(`/decks/${id}/document`, { responseType: 'blob' });
    return res.data;
  },
  getStats: async (): Promise<Record<string, DeckStats>> => {
    const res = await api.get('/decks/stats');
    return res.data;
  },
  getActivity: async (): Promise<StudyActivity> => {
    const res = await api.get<StudyActivity>('/decks/activity');
    return res.data;
  },
};

export const accountApi = {
  /**
   * Zona horaria de la cuenta: con ella decide el servidor cuándo empieza el día de estudio.
   * @returns si la cuenta tenía otra zona hasta ahora.
   */
  setTimeZone: async (timeZone: string): Promise<boolean> => {
    const res = await api.put<{ changed: boolean }>('/users/me/time-zone', { timeZone });
    return res.data?.changed === true;
  },
  /** Todos los datos de la cuenta en JSON, listos para descargar. */
  exportData: async (): Promise<Blob> => {
    const res = await api.get('/users/me/export', {
      responseType: 'blob',
      timeout: SLOW_REQUEST_TIMEOUT_MS,
    });
    return res.data;
  },
  /** Borra la cuenta y todos sus datos. No se puede deshacer. El servidor exige la prueba. */
  deleteAccount: async (proof: Reauth): Promise<void> => {
    await api.delete('/users/me', { data: proof });
  },
  /**
   * Cambia la contraseña. El servidor cierra las sesiones de los demás dispositivos y devuelve una
   * sesión nueva para este: lo que se devuelve es el token de esa sesión, no la contraseña.
   */
  renewSession: async (
    current: string,
    replacement: string,
    removePasskeys: boolean,
  ): Promise<string> => {
    const { data } = await api.put<{ token: string }>('/users/me/password', {
      currentPassword: current,
      newPassword: replacement,
      removePasskeys,
    });
    return data.token;
  },
  /** Cierra la sesión de todos los dispositivos, también este. */
  logoutEverywhere: async (removePasskeys: boolean): Promise<void> => {
    await api.delete('/users/me/sessions', { params: { removePasskeys } });
  },
  /** Apunta en la cuenta con qué versión (versionCode) de la app de Android se está usando. */
  recordAndroidAppVersion: async (version: number): Promise<void> => {
    await api.put('/users/me/android-app', { version });
  },
};

/**
 * Prueba de que quien tiene la sesión es el dueño de la cuenta, exigida para acciones sensibles: la
 * contraseña o, en las cuentas que solo entran con Google, una credencial reciente de Google.
 */
export type Reauth = { password: string } | { googleCredential: string };

/** Llave de acceso tal como se ve en los ajustes. */
export interface PasskeySummary {
  id: number;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** Reto de WebAuthn: su id y las opciones para el navegador. */
export interface PasskeyCeremony {
  requestId: string;
  options: BrowserOptions;
}

export const passkeysApi = {
  list: async (): Promise<PasskeySummary[]> => (await api.get('/users/me/passkeys')).data,
  /** Pide al dispositivo una llave nueva y la guarda en la cuenta. */
  addOnThisDevice: async (reauth: Reauth): Promise<PasskeySummary> => {
    const { data } = await api.post<PasskeyCeremony>('/users/me/passkeys/options', reauth);
    const credential = await createPasskey(data.options);
    const saved: PasskeySummary = (
      await api.post('/users/me/passkeys', {
        requestId: data.requestId,
        credential,
        name: deviceName(),
      })
    ).data;
    // Este dispositivo ya tiene llave: en el acceso, su botón irá el primero.
    markDeviceHasPasskey();
    return saved;
  },
  /** Borra la llave y devuelve las que quedan. */
  remove: async (id: number): Promise<PasskeySummary[]> =>
    (await api.delete(`/users/me/passkeys/${id}`)).data,
  /** Pide al servidor un reto para entrar con llave (vale 5 minutos y se gasta al usarlo). */
  startLogin: async (): Promise<PasskeyCeremony> =>
    (await api.post<PasskeyCeremony>('/auth/passkeys/login/options')).data,
  /** Comprueba la firma del dispositivo y devuelve el token de la sesión. */
  finishLogin: async (requestId: string, credential: Record<string, unknown>): Promise<string> => {
    const res = await api.post<{ token?: string }>('/auth/passkeys/login', {
      requestId,
      credential,
    });
    if (!res.data.token) throw new Error('Invalid authentication response');
    return res.data.token;
  },
};

export const notesApi = {
  /** Un tramo de las notas de un mazo. Con `seed`, el servidor las baraja y `order` no cuenta. */
  getStudyChunk: async (
    deckId: string,
    { offset, order, seed }: { offset: number; order: 'newest' | 'oldest'; seed?: string },
  ): Promise<StudyNotesChunk> => {
    const res = await api.get<StudyNotesChunk>(`/decks/${deckId}/study-notes`, {
      params: { offset, order: order === 'oldest' ? order : undefined, seed },
    });
    return res.data;
  },
  /** Buscador de tarjetas. Sin `deckId`, en todos los mazos. */
  getPage: async (
    deckId: string,
    page: number,
    search: string,
    tag: string,
    /** Solo las que se han fallado, de más a menos. */
    failed: boolean,
    signal?: AbortSignal,
  ): Promise<NotePage> => {
    const res = await api.get<NotePage>(deckId ? `/decks/${deckId}/notes/page` : '/notes/page', {
      params: { page, size: 25, search, tag, ...(failed && { order: 'failed' }) },
      signal,
    });
    return res.data;
  },
  getTags: async (deckId: string, signal?: AbortSignal): Promise<string[]> => {
    const res = await api.get<string[]>(deckId ? `/decks/${deckId}/notes/tags` : '/notes/tags', {
      signal,
    });
    return res.data;
  },
  create: async (data: NoteCreateBody, requestKey?: string): Promise<Note> => {
    const res = await api.post('/notes', data, idempotent(requestKey));
    return res.data;
  },
  update: async (id: string, data: NoteUpdateBody): Promise<Note> => {
    const res = await api.put<Note>(`/notes/${id}`, data);
    await updateSavedNote(id, res.data);
    return res.data;
  },
  delete: async (id: string): Promise<void> => {
    await api.delete(`/notes/${id}`);
    await updateSavedNote(id, null);
  },
  importBulk: async (
    deckId: string,
    dataList: ImportNoteBody[],
    requestId?: string,
  ): Promise<void> => {
    await api.post(`/decks/${deckId}/import`, dataList, idempotent(requestId));
  },
};

export const studyApi = {
  prepare: async (
    deckIds: string[],
    order: string,
    signal?: AbortSignal,
  ): Promise<Record<string, PreparedStudy>> => {
    const response = await api.post('/study/prepare', { deckIds, order }, { signal });
    return response.data;
  },
  getBatch: async (deckId: string, order: string, signal?: AbortSignal): Promise<StudyBatch> => {
    const res = await api.get<StudyBatch>(`/decks/${deckId}/study/batch`, {
      params: { limit: 50, order },
      signal,
    });
    return res.data;
  },
  reviewCard: async (cardId: string, data: ReviewBody): Promise<ReviewResult> => {
    const res = await api.post(`/cards/${cardId}/review`, data);
    return res.data;
  },
  restoreCard: async (
    cardId: string,
    cardState: Card,
    reviewId?: string,
  ): Promise<{ card: Card; alreadyUndone: boolean }> => {
    const res = await api.post(`/cards/${cardId}/restore`, { ...cardState, reviewId });
    return res.data;
  },
};

export const templatesApi = {
  getAll: async (): Promise<TemplateDeck[]> => {
    const res = await api.get('/templates');
    return res.data;
  },
  import: async (type: string, requestKey?: string): Promise<Deck> => {
    const res = await api.post(`/templates/import?type=${type}`, undefined, idempotent(requestKey));
    return res.data;
  },
};

/** Lo que admite el servidor en una denuncia; el motivo lo limita su campo (AiReportDialog). */
const MAX_REPORTED_MESSAGE = 8000;

export const aiApi = {
  // Con el cliente común: renueva la sesión caducada y no espera más de 20 s.
  definition: async (word: string): Promise<AiDefinitionResponse> => {
    const res = await api.get('/ai/definition', { params: { word }, timeout: 20_000 });
    return res.data;
  },
  chat: async (payload: AiChatPayload, signal?: AbortSignal): Promise<AiChatResponse> => {
    const res = await api.post('/ai/chat', payload, {
      timeout: SLOW_REQUEST_TIMEOUT_MS,
      signal,
    });
    return res.data;
  },
  /** Avisa de una respuesta de la IA ofensiva, falsa o peligrosa. */
  report: async (message: string, reason?: string): Promise<void> => {
    await api.post('/ai/reports', {
      message: message.slice(0, MAX_REPORTED_MESSAGE),
      reason: reason?.trim() || undefined,
    });
  },
  massDefine: async (words: string, signal?: AbortSignal): Promise<unknown> => {
    const res = await api.post('/ai/mass-define', { words } as AiMassDefinePayload, {
      timeout: SLOW_REQUEST_TIMEOUT_MS,
      signal,
    });
    return res.data;
  },
};
