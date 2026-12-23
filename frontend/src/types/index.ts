export interface Deck {
  id: string;
  userId: string;
  name: string;
  parentId: string | null;
  presetId: string | null;
  description: string;
  createdAt: string;
  /** Tarjetas nuevas que salen al día; falta si no hay límite. */
  newPerDay?: number | null;
}

export interface DeckStats {
  newCount: number;
  learningCount: number;
  reviewCount: number;
  totalCount: number;
  noteCount?: number;
}

/** Lo repasado, por día de estudio. */
export interface StudyActivity {
  streak: number;
  /** Porcentaje de respuestas que no fueron «Olvidada» en 30 días; falta si no hay ninguna. */
  accuracy?: number | null;
  /** Los últimos siete días, el más antiguo primero. */
  days: { date: string; reviews: number }[];
  /** Si alguna tarjeta se ha fallado al repasarla. Falta en lo guardado por versiones anteriores. */
  failed?: boolean;
}

export interface Card {
  id: string;
  noteId: string;
  cardOrdinal: number;
  state: string;
  due: string;
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
  learningStep: number;
  suspended: boolean;
  buried: boolean;
  flagColor: string | null;
  leech: boolean;
  createdAt: string;
}

export interface Note {
  id: string;
  userId: string;
  deckId: string;
  noteType: string;
  fieldsJson: string;
  tags: string;
  createdAt: string;
  updatedAt: string;
  /** Sube con cada cambio. */
  version?: number;
}

export interface DeckCreateBody {
  name: string;
  description?: string;
  parentId?: string;
}

export interface DeckUpdateBody {
  name: string;
  description?: string;
}

export interface NoteCreateBody {
  deckId: string;
  noteType?: string;
  fieldsJson: string;
  tags?: string;
}

export interface NoteUpdateBody {
  fieldsJson: string;
  tags?: string;
  /** La que se estaba viendo: si el servidor tiene otra, responde 409 y no la pisa. */
  version?: number;
}

export interface ImportNoteBody {
  noteType?: string;
  fieldsJson: string;
  tags?: string;
}

export interface ReviewBody {
  rating: number;
  timeTakenMs: number;
  requestId?: string;
  customIntervalMinutes?: number;
  /** `repetitions` de la tarjeta que vio el usuario: si el servidor tiene otro valor, responde 409. */
  expectedReps?: number;
  /** Cuándo se respondió (ISO-8601): un repaso enviado más tarde cuenta desde entonces. */
  reviewedAt?: string;
}

export interface ReviewResult {
  card: Card;
  reviewId: string;
  /** Plazos de cada botón para la próxima vez; un servidor anterior no los envía. */
  intervals?: Record<number, string>;
}

// DTOs from CardService.DueCardDto
export interface DueCardDto {
  card: Card;
  note: Note;
  intervals: Record<number, string>;
}

export interface StudyBatch {
  items: DueCardDto[];
  counts: DeckStats;
  hasMore: boolean;
}

export interface PreparedStudy {
  batch: StudyBatch;
  validForMs: number;
}

/** Lo que los modos de estudio necesitan de una nota. */
export type StudyNote = Pick<Note, 'id' | 'noteType' | 'fieldsJson' | 'tags'>;

/** Un tramo de las notas de un mazo; `next` es el principio del siguiente o nulo si no hay más. */
export interface StudyNotesChunk {
  notes: StudyNote[];
  total: number;
  next: number | null;
}

export interface NotePage {
  /** `lapses`: cuántas veces se ha fallado; solo llega al pedir las que más se fallan. */
  items: { note: Note; state: string; lapses?: number }[];
  total: number;
  page: number;
  size: number;
}

export interface TemplateDeck {
  id: string;
  name: string;
  description: string;
  icon?: string;
  category?: string;
  cardCount?: number;
}

export interface AiDefinitionResponse {
  definition: string;
}

export interface AiChatResponse {
  response: string;
}

export interface AiChatPayload {
  prompt: string;
  context?: string;
  /** Lo ya hablado, de lo más antiguo a lo más nuevo. */
  history?: TutorTurn[];
}

export interface TutorTurn {
  fromTutor: boolean;
  text: string;
}

export interface AiMassDefinePayload {
  words: string;
}
