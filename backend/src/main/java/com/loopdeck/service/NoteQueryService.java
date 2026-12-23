package com.loopdeck.service;

import com.loopdeck.exception.InvalidInputException;
import com.loopdeck.exception.RejectedInputException;
import com.loopdeck.model.Note;
import com.loopdeck.repository.CardRepository;
import com.loopdeck.repository.DeckRepository;
import com.loopdeck.service.NoteContents.Sized;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.Collection;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class NoteQueryService {
    private final DeckRepository decks;
    private final CardRepository cards;
    private final JdbcTemplate jdbc;
    private final NoteContents contents;
    /** {@code lapses}: las veces que se ha fallado al repasar; solo va al pedir las que más se fallan. */
    public record NoteItem(Note note, String state,
        @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL) Integer lapses) {}
    public record NotePage(Collection<NoteItem> items, long total, int page, int size) {}
    static final RowMapper<Sized> SIZED = (rs, row) -> new Sized(rs.getString("id"), rs.getInt("content_bytes"));
    /** Buscar «senalar» encuentra «Señalar» sin la tilde de las vocales. La ñ es otra letra y se respeta. */
    private static final String ACCENTED = "áàäâãéèëêíìïîóòöôõúùüûç", PLAIN = "aaaaaeeeeiiiiooooouuuuc";
    private static String matches(String value) {
        return "translate(LOWER(COALESCE(" + value + ",'')), '" + ACCENTED + "', '" + PLAIN + "') LIKE ? ESCAPE '!'";
    }
    /** El texto con sus huecos rellenos, como se lee en la lista. Solo lo tienen las notas de huecos. */
    private static final String FILLED = "regexp_replace(n.fields_json->>'text', '[{][{]c[0-9]+::|(::[^}]*)?[}][}]', '', 'g')";
    private static final String ANY_FIELD = String.join(" OR ",
        matches("n.fields_json->>'front'"), matches("n.fields_json->>'back'"), matches(FILLED), matches("n.tags"));
    /** Las tarjetas se guardan como HTML, y ahí «R&D» es «R&amp;D». Quitar las etiquetas en la consulta tarda 14 veces más. */
    private static String asHtml(String text) {
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }
    private static String like(String text) {
        return "%" + fold(text).replace("!","!!").replace("%","!%").replace("_","!_") + "%";
    }
    private static final String TAGGED = "AND (? = '' OR EXISTS (SELECT 1 FROM unnest(string_to_array(COALESCE(n.tags,''),',')) tag WHERE BTRIM(tag) = ?))";

    static String fold(String text) {
        String lower = text.toLowerCase(java.util.Locale.ROOT);
        var out = new StringBuilder(lower.length());
        lower.chars().forEach(c -> { int at = ACCENTED.indexOf(c); out.append(at < 0 ? (char) c : PLAIN.charAt(at)); });
        return out.toString();
    }

    /** Los fallos de cada nota, sumando sus tarjetas. No cuentan las de los huecos que ya no tiene. */
    private static final String FAILED = " JOIN (SELECT c.note_id, SUM(c.lapses) AS lapses FROM cards c JOIN decks d ON d.id = c.deck_id " +
        "WHERE d.user_id = ? AND c.lapses > 0 AND c.suspended = false GROUP BY c.note_id) f ON f.note_id = n.id";

    /** Con {@code deck} nulo busca en todos los mazos de la cuenta. {@code order}: vacío, lo último primero; `failed`, solo lo que se ha fallado, de más a menos. */
    public NotePage page(String user, String deck, int page, int size, String search, String tag, String order) {
        boolean failed = "failed".equals(order);
        if (!failed && !"".equals(order)) throw new InvalidInputException("Orden no válido");
        if (deck != null) own(user, deck);
        if (page < 0 || page > 100000 || size < 1 || size > 50 || search == null || search.length() > 500 || tag == null || tag.length() > 1000)
            throw new InvalidInputException("Filtros o tamaño de página no válidos");
        List<String> patterns = java.util.stream.Stream.of(search, asHtml(search)).distinct().map(NoteQueryService::like).toList();
        String filter = " FROM notes n" + (failed ? FAILED : "") + " WHERE n.user_id = ? AND (" + String.join(" OR ", java.util.Collections.nCopies(patterns.size(), ANY_FIELD)) + ") "
            + TAGGED + (deck == null ? "" : " AND n.deck_id = ?");
        List<Object> args = new java.util.ArrayList<>(failed ? List.of(user, user) : List.of(user));
        for (String pattern : patterns) args.addAll(java.util.Collections.nCopies(4, pattern));
        args.addAll(List.of(tag, tag));
        if (deck != null) args.add(deck);
        Long total = jdbc.queryForObject("SELECT COUNT(*)" + filter, Long.class, args.toArray());
        args.addAll(List.of(size, page * size));
        var lapses = new java.util.HashMap<String, Integer>();
        List<Sized> notes = jdbc.query("SELECT n.id, n.content_bytes" + (failed ? ", f.lapses" : "") + filter
            + " ORDER BY " + (failed ? "f.lapses DESC," : "") + "n.created_at DESC,n.id DESC LIMIT ? OFFSET ?", (rs, row) -> {
                if (failed) lapses.put(rs.getString("id"), rs.getInt("lapses"));
                return SIZED.mapRow(rs, row);
            }, args.toArray());
        var states = notes.isEmpty() ? Map.<String,String>of() : NoteStates.aggregate(cards.findCardStatesByNoteIds(notes.stream().map(Sized::id).toList()));
        return new NotePage(contents.all(user, notes, note -> new NoteItem(note, states.getOrDefault(note.getId(), "new"), lapses.get(note.getId()))), total == null ? 0 : total, page, size);
    }

    /** El mazo entero, de la más nueva a la más antigua. Se lee por partes a medida que se escribe la respuesta. */
    public Collection<Note> ofDeck(String user, String deck) {
        own(user, deck);
        return contents.all(user, jdbc.query("SELECT id, content_bytes FROM notes WHERE deck_id = ? AND user_id = ? ORDER BY created_at DESC, id DESC",
            SIZED, deck, user), note -> note);
    }

    /** Con {@code deck} nulo, las de todos los mazos de la cuenta. */
    @Transactional(readOnly = true)
    public List<String> tags(String user, String deck) {
        if (deck != null) own(user, deck);
        return jdbc.queryForList("SELECT DISTINCT BTRIM(tag) AS tag FROM notes n CROSS JOIN LATERAL unnest(string_to_array(COALESCE(n.tags,''),',')) tag " +
            "WHERE n.user_id = ? AND BTRIM(tag) <> ''" + (deck == null ? "" : " AND n.deck_id = ?") + " ORDER BY tag",
            String.class, deck == null ? new Object[] {user} : new Object[] {user, deck});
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
     * Solo se lee el contenido de las que entran. Con `seed` van barajadas, siempre igual para la misma semilla; si no, de la más nueva a la más antigua
     * o al revés (`order`).
     */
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
        List<Sized> chosen = jdbc.query(
            "WITH ranked AS (SELECT n.id, COALESCE(n.content_bytes, 0) AS content_bytes, ROW_NUMBER() OVER (ORDER BY " + by + ") AS place FROM notes n WHERE n.deck_id = ? AND n.user_id = ?), " +
            "chunk AS (SELECT * FROM ranked ORDER BY place OFFSET ? LIMIT ?), " +
            "sized AS (SELECT id, content_bytes, place, ROW_NUMBER() OVER (ORDER BY place) AS nth, SUM(content_bytes) OVER (ORDER BY place) AS bytes FROM chunk) " +
            "SELECT id, content_bytes FROM sized WHERE nth = 1 OR bytes <= ? ORDER BY place", SIZED, args.toArray());
        List<StudyNote> notes = contents.all(user, chosen, note -> new StudyNote(note.getId(), note.getNoteType(), note.getFieldsJson(), note.getTags())).stream().toList();
        Long count = jdbc.queryForObject("SELECT COUNT(*) FROM notes WHERE deck_id = ? AND user_id = ?", Long.class, deck, user);
        long total = count == null ? 0 : count;
        long next = (long) offset + chosen.size();
        return new StudyNotes(notes, total, !chosen.isEmpty() && next < total ? next : null);
    }
    private void own(String user, String deck) { decks.findByIdAndUserId(deck,user).orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe")); }
}
