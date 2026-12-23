package com.loopdeck.service;

import com.loopdeck.TestcontainersConfiguration;
import com.loopdeck.exception.ConflictException;
import com.loopdeck.exception.InvalidInputException;
import com.loopdeck.model.Card;
import com.loopdeck.model.Note;
import com.loopdeck.repository.CardRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayOutputStream;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Lo que una sola cuenta puede cargar, guardar y bloquear, también con peticiones a la vez, y su día de estudio. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class AccountLimitsIntegrationTest {
    private static final int MB = 1024 * 1024;

    @Autowired NoteQueryService queries;
    @Autowired CardService cards;
    @Autowired DeckService decks;
    @Autowired NoteImportService imports;
    @Autowired DeckDocumentService documents;
    @Autowired StudyPreparationService preparation;
    @Autowired StudyReviewService study;
    @Autowired AccountService accounts;
    @Autowired StudyCalendars calendars;
    @Autowired CardRepository cardRepository;
    @Autowired JdbcTemplate jdbc;
    String owner, deck;

    @BeforeEach void seed() {
        // Spring pone a cada prueba una petición simulada: aquí hace de muchas, y lo que reserva cada una no se sumaría.
        org.springframework.web.context.request.RequestContextHolder.resetRequestAttributes();
        owner = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(id,email,name) VALUES (?,?,?)", owner, owner + "@example.invalid", "Topes");
        deck = decks.createDeck(owner, new DeckService.CreateDeckRequest("Mazo", "", null)).getId();
    }
    @AfterEach void clean() { jdbc.update("DELETE FROM users WHERE id = ?", owner); }

    /** Notas con su tarjeta. El contenido se comprime mucho: en la tabla ocupa unas cien veces menos. */
    private void compressible(int count, int bytes) {
        jdbc.update("INSERT INTO notes(id,user_id,deck_id,note_type,fields_json,tags,created_at,updated_at) "
            + "SELECT left(?, 8) || lpad(i::text, 4, '0'), ?, ?, 'basic', jsonb_build_object('front', 'f' || i, 'back', repeat('x', ?)), '', "
            + "TIMESTAMP '2026-01-01' + i * INTERVAL '1 minute', now() FROM generate_series(1, ?) i",
            deck, owner, deck, bytes, count);
        jdbc.update("INSERT INTO cards(id,note_id,deck_id,card_ordinal,state,due) SELECT gen_random_uuid()::text, id, deck_id, 0, 'new', created_at FROM notes WHERE deck_id = ?", deck);
    }
    /** Contenido que no se puede comprimir, sin tarjetas. */
    private void fill(int notes, int bytes) {
        jdbc.update("INSERT INTO notes(id,user_id,deck_id,note_type,fields_json,tags) SELECT gen_random_uuid()::text, ?, ?, 'basic', "
            + "jsonb_build_object('front', 'f' || i, 'back', repeat(md5(i::text), ?)), '' FROM generate_series(1, ?) i", owner, deck, bytes / 32, notes);
    }
    private String id(int i) { return deck.substring(0, 8) + String.format("%04d", i); }
    private static String fields(String back) { return "{\"front\":\"f\",\"back\":\"" + back + "\"}"; }
    private long stored() { return jdbc.queryForObject("SELECT COALESCE(SUM(octet_length(fields_json::text)),0) FROM notes WHERE user_id = ?", Long.class, owner); }

    /** Hace a la vez todas las llamadas y dice cuántas han salido bien; las demás solo pueden ser por el tope. */
    private static int accepted(List<Callable<Object>> calls) throws Exception {
        int accepted = 0;
        try (var pool = Executors.newFixedThreadPool(calls.size())) {
            for (var result : pool.invokeAll(calls)) {
                try { result.get(); accepted++; }
                catch (java.util.concurrent.ExecutionException e) {
                    if (!(e.getCause() instanceof ConflictException)) throw e;
                }
            }
        }
        return accepted;
    }

    @Test void whatIsReadAtOnceIsMeasuredUncompressed() {
        compressible(30, MB);
        assertTrue(jdbc.queryForObject("SELECT SUM(pg_column_size(fields_json)) FROM notes WHERE deck_id = ?", Long.class, deck) < MB);

        assertEquals(1, queries.studyNotes(owner, deck, 0, "newest", "").notes().size());
        assertEquals(1L, queries.studyNotes(owner, deck, 0, "newest", "").next());
        var batch = cards.getStudyBatch(owner, deck, 20, "new_first");
        assertEquals(3, batch.items().size());
        assertTrue(batch.hasMore());
        assertEquals(30, batch.counts().newCount());
        assertEquals(3, cards.getDueCards(owner, deck, 20).size());
    }

    @Test void severalDecksOfPhotosArePreparedUntilTheyFitAndTheRestSayThereIsMore() {
        compressible(2, 3 * MB / 2);
        String second = decks.createDeck(owner, new DeckService.CreateDeckRequest("Otro", "", null)).getId();
        jdbc.update("INSERT INTO notes(id,user_id,deck_id,note_type,fields_json,tags) SELECT gen_random_uuid()::text, user_id, ?, note_type, fields_json, tags FROM notes WHERE deck_id = ?", second, deck);
        jdbc.update("INSERT INTO cards(id,note_id,deck_id,card_ordinal,state,due) SELECT gen_random_uuid()::text, id, deck_id, 0, 'new', created_at FROM notes WHERE deck_id = ?", second);

        var prepared = preparation.prepare(owner, List.of(deck, second), "new_first");

        assertEquals(2, prepared.values().stream().mapToInt(value -> value.batch().items().size()).sum());
        prepared.values().forEach(value -> assertEquals(value.batch().items().size() < 2, value.batch().hasMore()));
    }

    @Test void aPageAndAWholeDeckArriveCompleteAndInOrderAlthoughTheyAreReadInParts() {
        compressible(12, MB);
        List<String> newest = IntStream.rangeClosed(1, 12).map(i -> 13 - i).mapToObj(this::id).toList();

        var page = queries.page(owner, deck, 0, 25, "", "", "");
        assertFalse(page.items() instanceof List, "con 12 MB no se puede cargar todo de una vez");
        assertEquals(12, page.items().size());
        assertEquals(newest, page.items().stream().map(item -> item.note().getId()).toList());
        assertEquals(newest, queries.ofDeck(owner, deck).stream().map(Note::getId).toList());
        assertEquals(12, new ObjectMapper().valueToTree(page).get("items").size());
    }

    @Test void theExportHasEveryNoteAlthoughItReadsThemBySize() throws Exception {
        compressible(9, MB);
        var out = new ByteArrayOutputStream();
        accounts.exportTo(owner, out, 4);
        assertEquals(IntStream.rangeClosed(1, 9).mapToObj(this::id).toList(),
            new ObjectMapper().readTree(out.toByteArray()).get("notes").valueStream().map(note -> note.get("id").asString()).toList());
    }

    @Test void groupsNeverPassTheSizeUnlessASingleNoteDoes() {
        var all = List.of(new NoteContents.Sized("a", 5), new NoteContents.Sized("b", 5), new NoteContents.Sized("c", 1),
            new NoteContents.Sized("d", 99), new NoteContents.Sized("e", 1));
        var groups = new ArrayList<List<String>>();
        NoteContents.groups(all, 10).forEachRemaining(group -> groups.add(group.stream().map(NoteContents.Sized::id).toList()));
        assertEquals(List.of(List.of("a", "b"), List.of("c"), List.of("d"), List.of("e")), groups);
    }

    @Test void simultaneousRequestsCannotPassTheContentLimit() throws Exception {
        fill(95, MB);
        long before = stored();
        String photo = fields("x".repeat(MB));
        List<Callable<Object>> calls = new ArrayList<>(Collections.nCopies(8, () ->
            imports.importNotes(owner, deck, Collections.nCopies(4, new CardService.CreateNoteRequest(deck, "basic", photo, "")), null)));
        calls.addAll(Collections.nCopies(8, () -> cards.createNote(owner, new CardService.CreateNoteRequest(deck, "basic", photo, ""))));

        assertTrue(accepted(calls) > 0);

        assertTrue(stored() > before);
        // Los espacios que PostgreSQL añade al JSON no cuentan.
        assertTrue(stored() <= UsageLimits.MAX_NOTE_BYTES_TOTAL + 1_000, "ocupa " + stored());
    }

    @Test void aFullAccountCanCorrectItsTextsButNotGrowThroughThemWithoutLimit() {
        fill(100, MB);
        fill(600, 32);
        jdbc.update("UPDATE notes SET id = 'corta-' || substr(?, 1, 8) || '-' || n FROM (SELECT id AS old, ROW_NUMBER() OVER () AS n FROM notes "
            + "WHERE user_id = ? AND content_bytes < 1000) short WHERE id = old", owner, owner);
        String longer = fields("y".repeat(19_900));
        int grown = 0;
        try {
            for (int i = 1; i <= 600; i++, grown++)
                cards.updateNote(owner, "corta-" + owner.substring(0, 8) + "-" + i, new CardService.UpdateNoteRequest(longer, null));
        } catch (ConflictException full) {
            // Se ha acabado el margen.
        }
        assertTrue(grown > 400 && grown < 600, "han crecido " + grown);
        assertTrue(stored() <= UsageLimits.MAX_NOTE_BYTES_TOTAL + UsageLimits.EDITING_MARGIN_BYTES + 100_000);
        // Acortar siempre se puede.
        cards.updateNote(owner, "corta-" + owner.substring(0, 8) + "-1", new CardService.UpdateNoteRequest(fields("z"), null));
    }

    @Test void theCardsOfAnAccountHaveALimitToo() {
        fill(1, 32);
        jdbc.update("INSERT INTO cards(id,note_id,deck_id,card_ordinal,state,due) SELECT gen_random_uuid()::text, n.id, n.deck_id, i, 'new', now() "
            + "FROM notes n, generate_series(1, ?) i WHERE n.deck_id = ?", UsageLimits.MAX_CARDS - 2, deck);
        var three = new CardService.CreateNoteRequest(deck, "cloze", "{\"text\":\"{{c1::a}} {{c2::b}} {{c3::c}}\"}", "");
        var two = new CardService.CreateNoteRequest(deck, "cloze", "{\"text\":\"{{c1::a}} {{c2::b}}\"}", "");

        assertThrows(ConflictException.class, () -> imports.importNotes(owner, deck, List.of(three), null));
        assertThrows(ConflictException.class, () -> cards.createNote(owner, three));
        Note note = cards.createNote(owner, two);
        assertThrows(ConflictException.class, () -> cards.updateNote(owner, note.getId(), new CardService.UpdateNoteRequest(three.fieldsJson(), null)));
    }

    @Test void simultaneousDocumentsCannotPassTheirLimit() throws Exception {
        jdbc.update("INSERT INTO deck_documents(deck_id,file_data,file_name,content_type) VALUES (?, decode(repeat('00', ?), 'hex'),'a.txt','text/plain')", deck, 99 * MB);
        var others = IntStream.range(0, 4).mapToObj(i -> decks.createDeck(owner, new DeckService.CreateDeckRequest("D" + i, "", null)).getId()).toList();
        List<Callable<Object>> uploads = others.stream().<Callable<Object>>map(id -> () -> {
            documents.store(owner, id, new MockMultipartFile("file", "a.pdf", "application/pdf", new byte[700_000]));
            return id;
        }).toList();
        assertEquals(1, accepted(uploads));
    }

    @Test void siblingsReviewedAtTheSameTimeAndADeckDeletedMeanwhileDoNotBlockEachOther() throws Exception {
        for (int round = 0; round < 8; round++) {
            String busy = decks.createDeck(owner, new DeckService.CreateDeckRequest("R" + round, "", null)).getId();
            for (int i = 0; i < 3; i++) cards.createNote(owner, new CardService.CreateNoteRequest(busy, "reverse", fields("b"), ""));
            List<Callable<Object>> calls = new ArrayList<>();
            for (Card card : cardRepository.findByDeckId(busy)) calls.add(() -> {
                try { return study.review(owner, card.getId(), 3, 100, UUID.randomUUID().toString()); }
                catch (IllegalArgumentException deleted) { return deleted; }
            });
            if (round % 2 == 1) calls.add(() -> { decks.deleteDeck(owner, busy); return busy; });
            // Un interbloqueo saldría como un error de la base de datos.
            assertEquals(calls.size(), accepted(calls));
        }
    }

    @Test void theStudyDayFollowsTheZoneOfTheAccount() {
        assertEquals(ZoneId.of("Europe/Madrid"), calendars.of(owner).zone());
        assertThrows(InvalidInputException.class, () -> accounts.setTimeZone(owner, "Marte/Olimpo"));
        assertThrows(InvalidInputException.class, () -> accounts.setTimeZone(owner, "+02:00"));
        var note = cards.createNote(owner, new CardService.CreateNoteRequest(deck, "reverse", fields("b"), ""));

        // Dos zonas separadas por 24 horas: en una de las dos, lo que vence dentro de 13 horas ya es de otro día.
        Instant due = Instant.now().plus(Duration.ofHours(13));
        Card card = cardRepository.findByNoteId(note.getId()).get(0);
        card.setState("review"); card.setDue(due); card.setIntervalDays(3.0);
        cardRepository.save(card);
        for (String zone : List.of("Pacific/Kiritimati", "Pacific/Honolulu", "America/Mexico_City", "Asia/Tokyo")) {
            accounts.setTimeZone(owner, zone);
            StudyCalendar calendar = calendars.of(owner);
            assertEquals(ZoneId.of(zone), calendar.zone());
            long expected = due.isBefore(calendar.dayEnd(Instant.now())) ? 1 : 0;
            assertEquals(expected, decks.getDeckStats(owner).get(deck).reviewCount(), zone);
            assertEquals(expected, cards.getStudyBatch(owner, deck, 10, "review_first").counts().reviewCount(), zone);
            assertEquals(expected, preparation.prepare(owner, List.of(deck), "new_first").get(deck).batch().counts().reviewCount(), zone);
        }

        var result = study.review(owner, card.getId(), 4, 100, UUID.randomUUID().toString());
        assertEquals(Math.round(result.card().getIntervalDays()), new StudyCalendar(ZoneId.of("Asia/Tokyo")).daysBetween(Instant.now(), result.card().getDue()));
    }

    @Test void appliedImportsAreForgottenAfterAMonth() {
        String old = UUID.randomUUID().toString(), recent = UUID.randomUUID().toString();
        for (String id : List.of(old, recent)) imports.importNotes(owner, deck, List.of(new CardService.CreateNoteRequest(deck, "basic", fields("b"), "")), id);
        jdbc.update("UPDATE note_imports SET created_at = created_at - interval '31 days' WHERE id = ?", old);
        imports.purgeOld();
        assertEquals(List.of(recent), jdbc.queryForList("SELECT id FROM note_imports WHERE user_id = ?", String.class, owner));
    }
}
