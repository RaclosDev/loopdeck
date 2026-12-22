package com.loopdeck.service;

import com.loopdeck.exception.RejectedInputException;
import com.loopdeck.model.Card;
import com.loopdeck.model.Note;
import com.loopdeck.repository.CardRepository;
import com.loopdeck.repository.DeckRepository;
import com.loopdeck.repository.NoteRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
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
    private final StudyCalendar calendar;
    private final IdempotencyKeys idempotency;


    public record CreateNoteRequest(String deckId, String noteType, String fieldsJson, String tags) {}
    public record UpdateNoteRequest(String fieldsJson, String tags) {}


    @Transactional(readOnly = true)
    public List<Note> getNotesByDeck(String userId, String deckId) {
        deckRepository.findByIdAndUserId(deckId, userId)
                .orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe"));
        return noteRepository.findByDeckIdOrderByCreatedAtDesc(deckId);
    }

    @Transactional
    public Note createNote(String userId, CreateNoteRequest req) {
        return createNote(userId, req, null);
    }

    /** Con {@code requestKey}, repetir la misma petición devuelve la nota ya creada en vez de otra igual. */
    @Transactional
    public Note createNote(String userId, CreateNoteRequest req, String requestKey) {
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
        Note note = noteRepository.findByIdAndUserId(noteId, userId)
                .orElseThrow(() -> new RejectedInputException("Esa tarjeta ya no existe"));
        NoteContent content = NoteContent.validate(note.getNoteType(), req.fieldsJson(), req.tags() == null ? note.getTags() : req.tags());
        int size = UsageLimits.bytes(content.fieldsJson()), previousSize = UsageLimits.bytes(note.getFieldsJson());
        UsageLimits.checkNoteSize(size, previousSize);
        if (size > previousSize && size > UsageLimits.ALWAYS_EDITABLE_BYTES) {
            UsageLimits.checkNoteBytes(noteRepository.sumContentBytesByUserId(userId), size - previousSize);
        }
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
            for (int ordinal : content.ordinals()) {
                if (!byOrdinal.containsKey(ordinal)) cardRepository.save(Card.builder().noteId(noteId).deckId(note.getDeckId()).cardOrdinal(ordinal).build());
            }
        }
        return note;
    }

    @Transactional
    public void deleteNote(String userId, String noteId) {
        Note note = noteRepository.findByIdAndUserId(noteId, userId)
                .orElseThrow(() -> new RejectedInputException("Esa tarjeta ya no existe"));
        // Cards are deleted via cascade
        noteRepository.delete(note);
    }


    public record DueCardDto(Card card, Note note, Map<Integer, String> intervals) {}

    @Transactional(readOnly = true)
    public List<DueCardDto> getDueCards(String userId, String deckId, int limit) {
        deckRepository.findByIdAndUserId(deckId, userId)
                .orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe"));
        
        if (limit < 1 || limit > 1000) throw new com.loopdeck.exception.InvalidInputException("El tamaño de repaso debe estar entre 1 y 1000");
        Instant now = Instant.now();
        List<Card> dueCards = cardRepository.findDueCardsByDeckId(deckId, now, calendar.dayEnd(now), limit);
        
        // Fetch all related notes in a single batch query
        List<String> noteIds = dueCards.stream().map(Card::getNoteId).toList();
        Map<String, Note> notesMap = noteRepository.findAllById(noteIds)
                .stream()
                .collect(java.util.stream.Collectors.toMap(Note::getId, n -> n));
                
        var intervalMap = fsrsScheduler.previewAll(dueCards);
        return dueCards.stream()
                .map(c -> new DueCardDto(c, notesMap.get(c.getNoteId()), intervalMap.get(c.getId())))
                .toList();
    }

    public record StudyBatch(List<DueCardDto> items, DeckService.DeckStats counts, boolean hasMore) {}

    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public StudyBatch getStudyBatch(String userId, String deckId, int limit, String order) {
        deckRepository.findByIdAndUserId(deckId, userId).orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe"));
        if (limit < 1 || limit > 100 || !List.of("new_first", "review_first", "mixed").contains(order))
            throw new com.loopdeck.exception.InvalidInputException("Configuración de repaso no válida");
        Instant now = Instant.now();
        Instant dayEnd = calendar.dayEnd(now);
        var dueCards = cardRepository.findStudyBatch(deckId, now, dayEnd, limit, order);
        var noteIds = dueCards.stream().map(Card::getNoteId).distinct().toList();
        var notes = noteIds.isEmpty() ? Map.<String,Note>of() : noteRepository.findAllById(noteIds).stream().collect(java.util.stream.Collectors.toMap(Note::getId, note -> note));
        var intervalMap = fsrsScheduler.previewAll(dueCards);
        var items = dueCards.stream().map(card -> new DueCardDto(card, notes.get(card.getNoteId()), intervalMap.get(card.getId()))).toList();
        var raw = cardRepository.getStatsForDecks(List.of(deckId), now, dayEnd);
        var counts = raw.isEmpty() ? new DeckService.DeckStats(deckId,0,0,0,0,0) : new DeckService.DeckStats(deckId,
            count(raw.get(0).getNewCount()), count(raw.get(0).getLearningCount()), count(raw.get(0).getReviewCount()),
            count(raw.get(0).getTotalCount()), count(raw.get(0).getNoteCount()));
        return new StudyBatch(items, counts, counts.newCount() + counts.learningCount() + counts.reviewCount() > items.size());
    }
    private static long count(Long value) { return value == null ? 0 : value; }

    @Transactional(readOnly = true)
    public Map<String, String> getCardStatesByDeck(String userId, String deckId) {
        deckRepository.findByIdAndUserId(deckId, userId)
                .orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe"));

        return NoteStates.aggregate(cardRepository.findCardStatesByDeckId(deckId));
    }

}
