package com.loopdeck.service;

import com.loopdeck.exception.InvalidInputException;
import com.loopdeck.model.Note;
import com.loopdeck.repository.CardRepository;
import com.loopdeck.repository.DeckRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.List;

@Service
@RequiredArgsConstructor
public class NoteQueryService {
    private final DeckRepository decks;
    private final CardRepository cards;
    private final JdbcTemplate jdbc;
    public record NoteItem(Note note, String state) {}
    public record NotePage(List<NoteItem> items, long total, int page, int size) {}
    private static final String FILTER = " FROM notes n WHERE n.deck_id = ? AND n.user_id = ? " +
        "AND (LOWER(COALESCE(n.fields_json->>'front','')) LIKE ? ESCAPE '!' " +
        "OR LOWER(COALESCE(n.fields_json->>'back','')) LIKE ? ESCAPE '!' " +
        "OR LOWER(COALESCE(n.fields_json->>'text','')) LIKE ? ESCAPE '!') " +
        "AND (? = '' OR EXISTS (SELECT 1 FROM unnest(string_to_array(COALESCE(n.tags,''),',')) tag WHERE BTRIM(tag) = ?))";

    @Transactional(readOnly = true)
    public NotePage page(String user, String deck, int page, int size, String search, String tag) {
        own(user, deck);
        if (page < 0 || page > 100000 || size < 1 || size > 50 || search == null || search.length() > 500 || tag == null || tag.length() > 1000)
            throw new InvalidInputException("Filtros o tamaño de página no válidos");
        String pattern = "%" + search.toLowerCase(java.util.Locale.ROOT).replace("!","!!").replace("%","!%").replace("_","!_") + "%";
        Long total = jdbc.queryForObject("SELECT COUNT(*)" + FILTER, Long.class, deck,user,pattern,pattern,pattern,tag,tag);
        List<Note> notes = jdbc.query("SELECT n.*" + FILTER + " ORDER BY n.created_at DESC,n.id DESC LIMIT ? OFFSET ?", (rs, row) -> {
            Note note = new Note(); note.setId(rs.getString("id")); note.setUserId(user); note.setDeckId(deck);
            note.setNoteType(rs.getString("note_type")); note.setFieldsJson(rs.getString("fields_json")); note.setTags(rs.getString("tags"));
            var created = rs.getObject("created_at", java.time.LocalDateTime.class);
            var updated = rs.getObject("updated_at", java.time.LocalDateTime.class);
            note.setCreatedAt(created == null ? null : created.toInstant(java.time.ZoneOffset.UTC));
            note.setUpdatedAt(updated == null ? null : updated.toInstant(java.time.ZoneOffset.UTC));
            return note;
        }, deck,user,pattern,pattern,pattern,tag,tag,size,page * size);
        var states = notes.isEmpty() ? java.util.Map.<String,String>of() : NoteStates.aggregate(cards.findCardStatesForNotes(deck, notes.stream().map(Note::getId).toList()));
        return new NotePage(notes.stream().map(note -> new NoteItem(note, states.getOrDefault(note.getId(), "new"))).toList(), total == null ? 0 : total, page, size);
    }
    @Transactional(readOnly = true)
    public List<String> tags(String user, String deck) {
        own(user, deck);
        return jdbc.queryForList("SELECT DISTINCT BTRIM(tag) AS tag FROM notes n CROSS JOIN LATERAL unnest(string_to_array(COALESCE(n.tags,''),',')) tag " +
            "WHERE n.deck_id = ? AND n.user_id = ? AND BTRIM(tag) <> '' ORDER BY tag", String.class, deck, user);
    }
    public record StudyNote(String id, String noteType, String fieldsJson, String tags) {}
    /** `next` es el `offset` del tramo siguiente; nulo si este es el último. */
    public record StudyNotes(List<StudyNote> notes, long total,
        @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.ALWAYS) Long next) {}
    static final int STUDY_NOTES = 200;
    static final int STUDY_BYTES = 1_000_000;
    private static final int MAX_OFFSET = 1_000_000;

    /**
     * Un tramo de las notas del mazo para los modos de estudio: hasta 200 notas o cerca de 1 MB, siempre al menos una.
     * El tamaño de cada nota se mira sin leer su contenido (`pg_column_size`: lo que ocupa guardada), y solo se leen las
     * que entran. Con `seed` van barajadas, siempre igual para la misma semilla; si no, de la más nueva a la más antigua
     * o al revés (`order`).
     */
    @Transactional(readOnly = true)
    public StudyNotes studyNotes(String user, String deck, int offset, String order, String seed) {
        own(user, deck);
        boolean oldestFirst = "oldest".equals(order);
        if (offset < 0 || offset > MAX_OFFSET || seed == null || seed.length() > 64 || !(oldestFirst || "newest".equals(order)))
            throw new InvalidInputException("Tramo, orden o semilla no válidos");
        String by = !seed.isEmpty() ? "md5(n.id || CAST(? AS text)), n.id"
            : oldestFirst ? "n.created_at ASC, n.id ASC" : "n.created_at DESC, n.id DESC";
        List<Object> args = new java.util.ArrayList<>();
        if (!seed.isEmpty()) args.add(seed);
        args.addAll(List.of(deck, user, offset, STUDY_NOTES, STUDY_BYTES));
        List<StudyNote> notes = jdbc.query(
            "WITH ranked AS (SELECT n.id, ROW_NUMBER() OVER (ORDER BY " + by + ") AS place FROM notes n WHERE n.deck_id = ? AND n.user_id = ?), " +
            "chunk AS (SELECT id, place FROM ranked ORDER BY place OFFSET ? LIMIT ?), " +
            "sized AS (SELECT c.id, c.place, ROW_NUMBER() OVER (ORDER BY c.place) AS nth, " +
            "SUM(COALESCE(pg_column_size(n.fields_json), 0)) OVER (ORDER BY c.place) AS bytes FROM chunk c JOIN notes n ON n.id = c.id) " +
            "SELECT n.id, n.note_type, n.fields_json, n.tags FROM sized s JOIN notes n ON n.id = s.id WHERE s.nth = 1 OR s.bytes <= ? ORDER BY s.place",
            (rs, row) -> new StudyNote(rs.getString("id"), rs.getString("note_type"), rs.getString("fields_json"), rs.getString("tags")), args.toArray());
        Long count = jdbc.queryForObject("SELECT COUNT(*) FROM notes WHERE deck_id = ? AND user_id = ?", Long.class, deck, user);
        long total = count == null ? 0 : count;
        long next = (long) offset + notes.size();
        return new StudyNotes(notes, total, !notes.isEmpty() && next < total ? next : null);
    }
    private void own(String user, String deck) { decks.findByIdAndUserId(deck,user).orElseThrow(() -> new IllegalArgumentException("Mazo no encontrado")); }
}
