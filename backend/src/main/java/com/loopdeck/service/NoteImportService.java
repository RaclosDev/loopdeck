package com.loopdeck.service;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import com.loopdeck.exception.ConflictException;
import com.loopdeck.exception.InvalidInputException;
import com.loopdeck.exception.RejectedInputException;
import com.loopdeck.exception.TooManyRequestsException;
import com.loopdeck.repository.DeckRepository;
import com.loopdeck.repository.NoteRepository;
import com.loopdeck.security.SlidingWindowLimiter;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

@Service
@RequiredArgsConstructor
public class NoteImportService {
    private final DeckRepository decks;
    private final NoteRepository notes;
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    public record ImportResult(int importedCount, boolean alreadyApplied) {}
    private record PreparedNote(String id, NoteContent content, LocalDateTime createdAt) {}
    private record PreparedCard(String id, String noteId, int ordinal, LocalDateTime createdAt) {}

    /**
     * Ritmo de importación por cuenta: cada petición gasta una unidad por cada 256 KB (al menos una). Deja importar
     * de una vez las 100.000 notas de texto que admite una cuenta, o unos 300 MB por hora de notas con fotos, pero
     * no importar y borrar sin parar.
     */
    static final int IMPORT_UNITS_PER_HOUR = 1_200;
    private static final int IMPORT_UNIT_BYTES = 256 * 1024;
    private final SlidingWindowLimiter pace = new SlidingWindowLimiter(60 * 60_000L);

    @Transactional
    public ImportResult importNotes(String user, String deck, List<CardService.CreateNoteRequest> requests, String requestId) {
        decks.findByIdAndUserId(deck, user).orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe"));
        if (requests == null || requests.isEmpty() || requests.size() > 500) throw new InvalidInputException("El lote debe contener entre 1 y 500 notas");
        List<NoteContent> contents = requests.stream().map(req -> {
            if (req == null) throw new InvalidInputException("El lote contiene una nota vacía");
            return NoteContent.validate(req.noteType(), req.fieldsJson(), req.tags());
        }).toList();
        long size = 0;
        for (NoteContent content : contents) {
            int bytes = UsageLimits.bytes(content.fieldsJson());
            UsageLimits.checkNoteSize(bytes, 0);
            size += bytes;
        }
        if (!pace.tryAcquire(user, 1 + (int) (size / IMPORT_UNIT_BYTES), IMPORT_UNITS_PER_HOUR, System.currentTimeMillis()))
            throw new TooManyRequestsException("Has importado mucho en poco tiempo. Inténtalo de nuevo más tarde");
        decks.lockAccountContent(user);
        if (requestId != null) {
            String id;
            try {
                id = UUID.fromString(requestId).toString();
                if (!id.equalsIgnoreCase(requestId)) throw new IllegalArgumentException();
            } catch (IllegalArgumentException ex) { throw new InvalidInputException("Identificador de lote no válido"); }
            String hash = digest(contents);
            int inserted = jdbc.update("INSERT INTO note_imports(id,user_id,deck_id,request_hash) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING", id, user, deck, hash);
            if (inserted == 0) {
                Boolean same = jdbc.queryForObject("SELECT user_id = ? AND deck_id = ? AND request_hash = ? FROM note_imports WHERE id = ?", Boolean.class, user, deck, hash, id);
                if (!Boolean.TRUE.equals(same)) throw new ConflictException("El identificador de lote ya corresponde a otra acción");
                return new ImportResult(contents.size(), true);
            }
        }
        // Tras el control de repeticiones (reenviar un lote ya aplicado sigue siendo inocuo). Si no cabe, la
        // transacción se deshace entera, también la marca del lote, y puede reintentarse tras borrar notas.
        UsageLimits.checkNotes(notes.countByUserId(user), contents.size());
        UsageLimits.checkNoteBytes(notes.sumContentBytesByUserId(user), size);
        UsageLimits.checkCards(notes.countCardsByUserId(user), contents.stream().mapToLong(content -> content.ordinals().size()).sum());
        // Cada nota, un microsegundo después de la anterior: así el explorador (las últimas primero) y la cola de
        // nuevas (las primeras primero) siguen el orden del lote, como si se hubieran creado a mano una tras otra.
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.MICROS);
        var prepared = new ArrayList<PreparedNote>();
        for (NoteContent content : contents) prepared.add(new PreparedNote(UUID.randomUUID().toString(), content, now.plus(prepared.size(), ChronoUnit.MICROS)));
        jdbc.batchUpdate("INSERT INTO notes(id,user_id,deck_id,note_type,fields_json,tags,created_at,updated_at) VALUES (?,?,?,?,CAST(? AS jsonb),?,?,?)", prepared, 100, (ps, note) -> {
            ps.setString(1,note.id()); ps.setString(2,user); ps.setString(3,deck); ps.setString(4,note.content().type());
            ps.setString(5,note.content().fieldsJson()); ps.setString(6,note.content().tags()); ps.setObject(7,note.createdAt()); ps.setObject(8,note.createdAt());
        });
        var cards = new ArrayList<PreparedCard>();
        for (var note : prepared) for (int ordinal : note.content().ordinals()) cards.add(new PreparedCard(UUID.randomUUID().toString(), note.id(), ordinal, note.createdAt()));
        jdbc.batchUpdate("INSERT INTO cards(id,note_id,deck_id,card_ordinal,state,due,interval_days,ease_factor,repetitions,lapses,learning_step,suspended,buried,is_leech,created_at) VALUES (?,?,?,?,'new',?,0,2.5,0,0,0,false,false,false,?)", cards, 100, (ps, card) -> {
            ps.setString(1,card.id()); ps.setString(2,card.noteId()); ps.setString(3,deck); ps.setInt(4,card.ordinal()); ps.setObject(5,card.createdAt()); ps.setObject(6,card.createdAt());
        });
        return new ImportResult(prepared.size(), false);
    }

    /** Los lotes ya aplicados solo se recuerdan por si la app los reenvía al no llegarle la respuesta. */
    @Scheduled(cron = "0 1 4 * * *", zone = "Europe/Madrid")
    @Transactional
    public int purgeOld() {
        return jdbc.update("DELETE FROM note_imports WHERE created_at < (now() AT TIME ZONE 'UTC') - make_interval(days => ?)", IdempotencyKeys.RETENTION_DAYS);
    }

    private String digest(List<NoteContent> contents) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(json.writeValueAsBytes(contents))); }
        catch (NoSuchAlgorithmException | JacksonException ex) { throw new IllegalStateException("Unable to identify import batch", ex); }
    }
}
