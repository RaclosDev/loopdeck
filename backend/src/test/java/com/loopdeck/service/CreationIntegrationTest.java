package com.loopdeck.service;

import com.loopdeck.TestcontainersConfiguration;
import com.loopdeck.exception.ConflictException;
import com.loopdeck.exception.InvalidInputException;
import com.loopdeck.exception.RejectedInputException;
import com.loopdeck.exception.TooManyRequestsException;
import com.loopdeck.model.Card;
import com.loopdeck.model.Deck;
import com.loopdeck.model.Note;
import com.loopdeck.repository.CardRepository;
import com.loopdeck.repository.NoteRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Crear sin duplicar cuando se repite la petición, y límites de tamaño de lo que se crea. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class CreationIntegrationTest {
    @Autowired CardService cards;
    @Autowired DeckService decks;
    @Autowired TemplateService templates;
    @Autowired NoteImportService imports;
    @Autowired NoteQueryService queries;
    @Autowired IdempotencyKeys keys;
    @Autowired CardRepository cardRepository;
    @Autowired NoteRepository notes;
    @Autowired JdbcTemplate jdbc;
    String owner, other;

    @BeforeEach void seed() {
        owner = UUID.randomUUID().toString();
        other = UUID.randomUUID().toString();
        for (String user : List.of(owner, other)) jdbc.update("INSERT INTO users(id,email,name) VALUES (?,?,?)", user, user + "@example.invalid", "Creation");
    }
    @AfterEach void clean() {
        for (String user : List.of(owner, other)) jdbc.update("DELETE FROM users WHERE id = ?", user);
    }

    static String key() { return UUID.randomUUID().toString(); }
    static String front(String text) { return "{\"front\":\"" + text + "\",\"back\":\"b\"}"; }
    Deck deck(String user) { return decks.createDeck(user, new DeckService.CreateDeckRequest("Mazo", "", null)); }
    static CardService.CreateNoteRequest note(Deck deck, String fields) { return new CardService.CreateNoteRequest(deck.getId(), "basic", fields, "bio"); }
    int count(String table, String user) { return jdbc.queryForObject("SELECT count(*) FROM " + table + " WHERE user_id = ?", Integer.class, user); }

    @Test void repeatingACreationReturnsTheSameResourceWithoutDuplicatingIt() {
        String deckKey = key(), noteKey = key(), templateKey = key();
        var request = new DeckService.CreateDeckRequest("Mazo", "", null);
        Deck deck = decks.createDeck(owner, request, deckKey);
        assertEquals(deck.getId(), decks.createDeck(owner, request, deckKey.toUpperCase(java.util.Locale.ROOT)).getId());

        Note note = cards.createNote(owner, note(deck, front("f")), noteKey);
        assertEquals(note.getId(), cards.createNote(owner, note(deck, front("f")), noteKey).getId());
        assertEquals(1, cardRepository.findByNoteId(note.getId()).size());

        Deck imported = templates.importTemplate(owner, "capitals-oceania", templateKey);
        int before = count("notes", owner);
        assertEquals(imported.getId(), templates.importTemplate(owner, "capitals-oceania", templateKey).getId());
        assertEquals(2, count("decks", owner));
        assertEquals(before, count("notes", owner));
    }

    @Test void twoIdenticalRequestsAtTheSameTimeCreateOnlyOne() throws Exception {
        Deck deck = deck(owner);
        String noteKey = key();
        var barrier = new CyclicBarrier(4);
        var pool = Executors.newFixedThreadPool(4);
        try {
            Callable<String> create = () -> { barrier.await(); return cards.createNote(owner, note(deck, front("f")), noteKey).getId(); };
            var ids = new HashSet<String>();
            for (var result : pool.invokeAll(List.of(create, create, create, create))) ids.add(result.get());
            assertEquals(1, ids.size());
            assertEquals(1, count("notes", owner));
        } finally { pool.shutdownNow(); }
    }

    @Test void aKeyBelongsToOneAccountOneActionAndOneContent() {
        Deck mine = deck(owner), foreign = deck(other);
        String shared = key();
        Note first = cards.createNote(owner, note(mine, front("f")), shared);
        assertNotEquals(first.getId(), cards.createNote(other, note(foreign, front("f")), shared).getId());

        assertThrows(ConflictException.class, () -> cards.createNote(owner, note(mine, front("otra cosa")), shared));
        assertThrows(ConflictException.class, () -> decks.createDeck(owner, new DeckService.CreateDeckRequest("Mazo", "", null), shared));
        assertThrows(InvalidInputException.class, () -> cards.createNote(owner, note(mine, front("f")), "no-es-un-uuid"));
        assertEquals(1, count("notes", owner));
    }

    @Test void aFailedCreationDoesNotSpendItsKeyAndADeletedResourceIsNotRecreated() {
        Deck deck = deck(owner);
        String retried = key(), deleted = key();
        assertThrows(RejectedInputException.class, () -> decks.createDeck(owner, new DeckService.CreateDeckRequest("Mazo", "x".repeat(5_001), null), retried));
        decks.createDeck(owner, new DeckService.CreateDeckRequest("Mazo", "corta", null), retried);

        Note note = cards.createNote(owner, note(deck, front("f")), deleted);
        cards.deleteNote(owner, note.getId());
        assertThrows(ConflictException.class, () -> cards.createNote(owner, note(deck, front("f")), deleted));
        assertEquals(0, count("notes", owner));
    }

    @Test void oldKeysArePurgedAndRecentOnesKept() {
        String recent = key(), old = key();
        decks.createDeck(owner, new DeckService.CreateDeckRequest("Uno", "", null), recent);
        decks.createDeck(owner, new DeckService.CreateDeckRequest("Dos", "", null), old);
        jdbc.update("UPDATE idempotency_keys SET created_at = now() - interval '31 days' WHERE request_key = ?", old);
        keys.purgeOld();
        assertEquals(List.of(recent), jdbc.queryForList("SELECT request_key FROM idempotency_keys WHERE user_id = ?", String.class, owner));
    }

    @Test void anImportKeepsItsOrderInTheExplorerAndInTheQueueOfNewCards() {
        Deck deck = deck(owner);
        for (int batch = 0; batch < 2; batch++) {
            int start = batch * 40;
            imports.importNotes(owner, deck.getId(), IntStream.range(start, start + 40).mapToObj(i -> note(deck, front("n" + i))).toList(), null);
        }
        var expected = IntStream.range(0, 80).mapToObj(i -> "n" + i).toList();
        var studied = cards.getStudyBatch(owner, deck.getId(), 80, "new_first").items().stream().map(item -> frontOf(item.note())).toList();
        assertEquals(expected, studied);

        var listed = new ArrayList<String>();
        for (int page = 0; page < 2; page++) queries.page(owner, deck.getId(), page, 40, "", "").items().forEach(item -> listed.add(frontOf(item.note())));
        assertEquals(expected.reversed(), listed);
        assertEquals(expected.reversed(), cards.getNotesByDeck(owner, deck.getId()).stream().map(CreationIntegrationTest::frontOf).toList());
    }
    static String frontOf(Note note) { return new tools.jackson.databind.ObjectMapper().readTree(note.getFieldsJson()).get("front").asString(); }

    @Test void aNoteWithSeveralPhotosFitsButAHugeOneIsRejectedInEveryPath() {
        Deck deck = deck(owner);
        String photos = front("x".repeat(1_400_000)), huge = front("x".repeat(1_600_000));
        Note note = cards.createNote(owner, note(deck, photos));
        assertThrows(RejectedInputException.class, () -> cards.createNote(owner, note(deck, huge)));
        assertThrows(RejectedInputException.class, () -> imports.importNotes(owner, deck.getId(), List.of(note(deck, huge)), null));
        assertThrows(RejectedInputException.class, () -> cards.updateNote(owner, note.getId(), new CardService.UpdateNoteRequest(huge, null)));
        assertEquals(1, count("notes", owner));

        // Una nota que ya se pasaba (de antes del límite) se puede editar mientras no crezca, y borrar.
        jdbc.update("UPDATE notes SET fields_json = CAST(? AS jsonb) WHERE id = ?", front("x".repeat(2_000_000)), note.getId());
        cards.updateNote(owner, note.getId(), new CardService.UpdateNoteRequest(front("x".repeat(1_900_000)), null));
        cards.deleteNote(owner, note.getId());
    }

    @Test void theStoredBytesAreCountedPerAccount() {
        Deck mine = deck(owner), foreign = deck(other);
        cards.createNote(owner, note(mine, front("f")));
        cards.createNote(other, note(foreign, front(new java.util.Random(1).ints(50_000, 'a', 'z').collect(StringBuilder::new, StringBuilder::appendCodePoint, StringBuilder::append).toString())));
        assertTrue(notes.sumContentBytesByUserId(owner) < 200);
        assertTrue(notes.sumContentBytesByUserId(other) > 20_000);
        assertEquals(0, notes.sumContentBytesByUserId("nadie"));
    }

    @Test void aDeckWithALongDescriptionFromBeforeTheLimitCanStillBeRenamed() {
        Deck deck = deck(owner);
        String old = "x".repeat(6_000);
        jdbc.update("UPDATE decks SET description = ? WHERE id = ?", old, deck.getId());
        assertEquals("Otro", decks.updateDeck(owner, deck.getId(), new DeckService.UpdateDeckRequest("Otro", old)).getName());
        assertThrows(RejectedInputException.class, () -> decks.updateDeck(owner, deck.getId(), new DeckService.UpdateDeckRequest("Otro", old + "x")));
    }

    @Test void importingWithoutPauseIsStoppedForThatAccountOnly() {
        Deck mine = deck(owner), foreign = deck(other);
        var photos = IntStream.range(0, 10).mapToObj(i -> note(mine, front("x".repeat(1_400_000)))).toList();
        String repeated = key();
        // El mismo lote repetido no escribe nada nuevo, pero también cuenta: 14 MB cada vez.
        int accepted = 0;
        try {
            while (accepted < 100) { imports.importNotes(owner, mine.getId(), photos, repeated); accepted++; }
        } catch (TooManyRequestsException expected) {
            assertTrue(accepted >= 20, "se admitieron " + accepted);
        }
        assertTrue(accepted < 100);
        assertEquals(1, imports.importNotes(other, foreign.getId(), List.of(note(foreign, front("f"))), null).importedCount());
    }
}
