package com.loopdeck.service;

import com.loopdeck.exception.ConflictException;
import com.loopdeck.exception.MissingContentException;
import com.loopdeck.exception.RejectedInputException;
import com.loopdeck.model.Card;
import com.loopdeck.model.Note;
import com.loopdeck.repository.CardRepository;
import com.loopdeck.repository.DeckRepository;
import com.loopdeck.repository.NoteRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class CardService {

    private final NoteRepository noteRepository;
    private final CardRepository cardRepository;
    private final DeckRepository deckRepository;
    private final FsrsSchedulerService fsrsScheduler;
    private final StudyCalendars calendars;
    private final IdempotencyKeys idempotency;
    private final NoteContents contents;
    private final PlatformTransactionManager transactions;


    public record CreateNoteRequest(String deckId, String noteType, String fieldsJson, String tags) {}
    public record UpdateNoteRequest(String fieldsJson, String tags, Long version) {
        public UpdateNoteRequest(String fieldsJson, String tags) { this(fieldsJson, tags, null); }
    }


    @Transactional
    public Note createNote(String userId, CreateNoteRequest req) {
        return createNote(userId, req, null);
    }

    /** Con {@code requestKey}, repetir la misma petición devuelve la nota ya creada en vez de otra igual. */
    @Transactional
    public Note createNote(String userId, CreateNoteRequest req, String requestKey) {
        deckRepository.lockAccountContent(userId);
        deckRepository.findByIdAndUserId(req.deckId(), userId)
                .orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe"));

        NoteContent content = NoteContent.validate(req.noteType(), req.fieldsJson(), req.tags());
        if (requestKey != null) {
            var created = idempotency.claim(userId, requestKey, "note", req.deckId(), content.type(), content.fieldsJson(), content.tags());
            if (created.isPresent()) {
                return noteRepository.findByIdAndUserId(created.get(), userId).orElseThrow(IdempotencyKeys::alreadyDeleted);
            }
        }
        int size = UsageLimits.bytes(content.fieldsJson());
        UsageLimits.checkNoteSize(size, 0);
        UsageLimits.checkNotes(noteRepository.countByUserId(userId), 1);
        UsageLimits.checkNoteBytes(noteRepository.sumContentBytesByUserId(userId), size);
        UsageLimits.checkCards(noteRepository.countCardsByUserId(userId), content.ordinals().size());
        Note note = Note.builder()
                .userId(userId)
                .deckId(req.deckId())
                .noteType(content.type())
                .fieldsJson(content.fieldsJson())
                .tags(content.tags())
                .build();
        noteRepository.save(note);
        if (requestKey != null) idempotency.complete(userId, requestKey, note.getId());

        for (int ordinal : content.ordinals()) {
            cardRepository.save(Card.builder().noteId(note.getId()).deckId(req.deckId()).cardOrdinal(ordinal).build());
        }

        return note;
    }

    @Transactional
    public Note updateNote(String userId, String noteId, UpdateNoteRequest req) {
        deckRepository.lockAccountContent(userId);
        Note note = noteRepository.findByIdAndUserId(noteId, userId)
                .orElseThrow(() -> new MissingContentException("Esa tarjeta ya no existe"));
        NoteContent content = NoteContent.validate(note.getNoteType(), req.fieldsJson(), req.tags() == null ? note.getTags() : req.tags());
        // El repaso y la lista pueden llevar un rato abiertos: no se pisa lo que se ha cambiado en otro sitio.
        if (req.version() != null && !req.version().equals(note.getVersion())) {
            // Si ya está guardado lo mismo, es el reintento de una petición cuya respuesta se perdió.
            if (content.tags().equals(note.getTags()) && NoteContent.sameFields(content.fieldsJson(), note.getFieldsJson())) return note;
            throw new ConflictException("Se ha cambiado en otro sitio: copia lo que has escrito, recarga y vuelve a editarla.");
        }
        int size = UsageLimits.bytes(content.fieldsJson()), previousSize = UsageLimits.bytes(note.getFieldsJson());
        UsageLimits.checkNoteSize(size, previousSize);
        if (size > previousSize) UsageLimits.checkEditedBytes(noteRepository.sumContentBytesByUserId(userId), size - previousSize, size);
        note.setFieldsJson(content.fieldsJson());
        note.setTags(content.tags());
        // Siempre cambia algo en la nota para que la versión avance y dos ediciones simultáneas no se pisen;
        // se vuelca antes de tocar las tarjetas para que el conflicto salga como tal y no como un error de unicidad.
        note.setUpdatedAt(Instant.now());
        noteRepository.saveAndFlush(note);
        if ("cloze".equals(note.getNoteType())) {
            // Una tarjeta nunca se borra al quitar su hueco: se suspende y conserva sus repasos, su estado y su programación.
            // Si el hueco vuelve, se reactiva la misma tarjeta.
            var byOrdinal = new java.util.HashMap<Integer, Card>();
            for (Card card : cardRepository.findByNoteId(noteId)) {
                byOrdinal.putIfAbsent(card.getCardOrdinal() == null ? 0 : card.getCardOrdinal(), card);
            }
            int first = content.ordinals().get(0);
            Card legacy = byOrdinal.get(0);
            if (legacy != null && !byOrdinal.containsKey(first)) {
                // Tarjeta heredada con el ordinal 0: pasa a ser la del primer hueco.
                byOrdinal.remove(0);
                legacy.setCardOrdinal(first);
                byOrdinal.put(first, legacy);
            }
            for (var entry : byOrdinal.entrySet()) {
                Card card = entry.getValue();
                boolean wanted = content.ordinals().contains(entry.getKey());
                if (wanted == Boolean.TRUE.equals(card.isSuspended())) card.setSuspended(!wanted);
                cardRepository.save(card);
            }
            long added = content.ordinals().stream().filter(ordinal -> !byOrdinal.containsKey(ordinal)).count();
            if (added > 0) UsageLimits.checkCards(noteRepository.countCardsByUserId(userId), added);
            for (int ordinal : content.ordinals()) {
                if (!byOrdinal.containsKey(ordinal)) cardRepository.save(Card.builder().noteId(noteId).deckId(note.getDeckId()).cardOrdinal(ordinal).build());
            }
        }
        return note;
    }

    @Transactional
    public void deleteNote(String userId, String noteId) {
        Note note = noteRepository.findByIdAndUserId(noteId, userId)
                .orElseThrow(() -> new MissingContentException("Esa tarjeta ya no existe"));
        // Cards are deleted via cascade
        noteRepository.delete(note);
    }


    public record DueCardDto(Card card, Note note, Map<Integer, String> intervals) {}

    public List<DueCardDto> getDueCards(String userId, String deckId, int limit) {
        deckRepository.findByIdAndUserId(deckId, userId)
                .orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe"));
        if (limit < 1 || limit > 1000) throw new com.loopdeck.exception.InvalidInputException("El tamaño de repaso debe estar entre 1 y 1000");
        Instant now = Instant.now();
        StudyCalendar calendar = calendars.of(userId);
        return withNotes(userId, cardRepository.findDueCardsByDeckId(deckId, now, calendar.dayEnd(now), limit), calendar);
    }

    public record StudyBatch(List<DueCardDto> items, DeckService.DeckStats counts, boolean hasMore) {}

    private record Queue(List<Card> cards, DeckService.DeckStats counts) {}

    public StudyBatch getStudyBatch(String userId, String deckId, int limit, String order) {
        deckRepository.findByIdAndUserId(deckId, userId).orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe"));
        if (limit < 1 || limit > 100 || !List.of("new_first", "review_first", "mixed").contains(order))
            throw new com.loopdeck.exception.InvalidInputException("Configuración de repaso no válida");
        Instant now = Instant.now();
        StudyCalendar calendar = calendars.of(userId);
        Instant dayEnd = calendar.dayEnd(now);
        Queue queue = Snapshot.read(transactions, () -> {
            var raw = cardRepository.getStatsForDecks(List.of(deckId), now, dayEnd);
            var counts = raw.isEmpty() ? new DeckService.DeckStats(deckId,0,0,0,0,0) : new DeckService.DeckStats(deckId,
                count(raw.get(0).getNewCount()), count(raw.get(0).getLearningCount()), count(raw.get(0).getReviewCount()),
                count(raw.get(0).getTotalCount()), count(raw.get(0).getNoteCount()));
            return new Queue(cardRepository.findStudyBatch(deckId, now, dayEnd, limit, order), counts);
        });
        var items = withNotes(userId, queue.cards(), calendar);
        var counts = queue.counts();
        return new StudyBatch(items, counts, counts.newCount() + counts.learningCount() + counts.reviewCount() > items.size());
    }

    /** Las tarjetas con su nota y sus plazos, hasta donde quepa el contenido: con muchas fotos la tanda sale más corta. */
    List<DueCardDto> withNotes(String userId, List<Card> cards, StudyCalendar calendar) {
        Map<String, Note> notes = contents.loadFirst(userId, cards.stream().map(Card::getNoteId).toList(), NoteContents.BATCH_BYTES);
        List<Card> loaded = cards.stream().filter(card -> notes.containsKey(card.getNoteId())).toList();
        var intervals = fsrsScheduler.previewAll(loaded, Instant.now(), calendar);
        return loaded.stream().map(card -> new DueCardDto(card, notes.get(card.getNoteId()), intervals.get(card.getId()))).toList();
    }

    private static long count(Long value) { return value == null ? 0 : value; }

    @Transactional(readOnly = true)
    public Map<String, String> getCardStatesByDeck(String userId, String deckId) {
        deckRepository.findByIdAndUserId(deckId, userId)
                .orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe"));

        return NoteStates.aggregate(cardRepository.findCardStatesByDeckId(deckId));
    }

}
