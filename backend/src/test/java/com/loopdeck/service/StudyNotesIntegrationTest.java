package com.loopdeck.service;

import com.loopdeck.TestcontainersConfiguration;
import com.loopdeck.exception.InvalidInputException;
import com.loopdeck.service.NoteQueryService.StudyNote;
import com.loopdeck.service.NoteQueryService.StudyNotes;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Las notas de un mazo por tramos: de quién son, en qué orden, dónde se cortan y que no falte ni se repita ninguna. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class StudyNotesIntegrationTest {
    @Autowired NoteQueryService queries;
    @Autowired JdbcTemplate jdbc;
    String owner, other, deck;

    @BeforeEach void seed() {
        // Spring pone a cada prueba una petición simulada: aquí hace de muchas, y lo que reserva cada una no se sumaría.
        org.springframework.web.context.request.RequestContextHolder.resetRequestAttributes();
        owner = UUID.randomUUID().toString(); other = UUID.randomUUID().toString(); deck = UUID.randomUUID().toString();
        for (String user : List.of(owner, other)) jdbc.update("INSERT INTO users(id,email,name) VALUES (?,?,?)", user, user + "@example.invalid", "Tramos");
        jdbc.update("INSERT INTO decks(id,user_id,name) VALUES (?,?,?)", deck, owner, "Mazo");
    }
    @AfterEach void clean() {
        for (String user : List.of(owner, other)) jdbc.update("DELETE FROM users WHERE id = ?", user);
    }

    /** Las notas `from`..`to`, creadas de tres en tres en el mismo instante para que el orden tenga empates. */
    private void add(int from, int to) {
        jdbc.update("INSERT INTO notes(id,user_id,deck_id,note_type,fields_json,tags,created_at,updated_at,version) " +
            "SELECT ? || LPAD(i::text, 5, '0'), ?, ?, 'basic', jsonb_build_object('front', 'f' || i, 'back', 'b'), 't', " +
            "TIMESTAMP '2026-01-01' + (i / 3) * INTERVAL '1 minute', now(), 0 FROM generate_series(?, ?) i", deck.substring(0, 8), owner, deck, from, to);
    }
    private String id(int i) { return deck.substring(0, 8) + String.format("%05d", i); }
    /** Contenido que no se puede comprimir, como una foto en base64. */
    private void fill(int i, int bytes) {
        jdbc.update("UPDATE notes SET fields_json = jsonb_build_object('front', (SELECT string_agg(md5(random()::text), '') FROM generate_series(1, ?)), 'back', 'b') WHERE id = ?",
            bytes / 32, id(i));
    }
    private StudyNotes chunk(int offset) { return queries.studyNotes(owner, deck, offset, "newest", ""); }
    private static List<String> ids(StudyNotes chunk) { return chunk.notes().stream().map(StudyNote::id).toList(); }
    private List<String> all(String order, String seed) {
        List<String> ids = new ArrayList<>();
        Long next = 0L;
        while (next != null) {
            StudyNotes chunk = queries.studyNotes(owner, deck, next.intValue(), order, seed);
            assertTrue(!chunk.notes().isEmpty() && chunk.notes().size() <= NoteQueryService.STUDY_NOTES);
            ids.addAll(ids(chunk));
            next = chunk.next();
        }
        return ids;
    }

    @Test void onlyTheOwnerOfTheDeckReadsItsNotes() {
        add(1, 1);
        assertThrows(com.loopdeck.exception.RejectedInputException.class, () -> queries.studyNotes(other, deck, 0, "newest", ""));
        assertThrows(com.loopdeck.exception.RejectedInputException.class, () -> queries.studyNotes(owner, "no-existe", 0, "newest", ""));
        StudyNote note = chunk(0).notes().get(0);
        assertEquals(new StudyNote(id(1), "basic", "{\"back\": \"b\", \"front\": \"f1\"}", "t"), note);
    }

    @Test void rejectsAnOffsetOrderOrSeedOutOfRange() {
        for (int offset : new int[] {-1, 1_000_001})
            assertThrows(InvalidInputException.class, () -> chunk(offset));
        assertThrows(InvalidInputException.class, () -> queries.studyNotes(owner, deck, 0, "n.id; DROP TABLE notes", ""));
        assertThrows(InvalidInputException.class, () -> queries.studyNotes(owner, deck, 0, "newest", "x".repeat(65)));
    }

    @Test void aNormalDeckArrivesInOneGoAndAnEmptyOneHasNoNext() {
        assertEquals(new StudyNotes(List.of(), 0, null), chunk(0));
        add(1, 200);
        StudyNotes whole = chunk(0);
        assertEquals(200, whole.notes().size());
        assertEquals(200, whole.total());
        assertNull(whole.next());
        assertEquals(new StudyNotes(List.of(), 200, null), chunk(200));
    }

    @Test void everyNoteArrivesOnceNewestFirstAndTheOtherOrderIsItsExactReverse() {
        add(1, 450);
        assertEquals(List.of(450L, 200L), List.of(chunk(0).total(), chunk(0).next()));
        List<String> newest = all("newest", "");
        assertEquals(IntStream.rangeClosed(1, 450).map(i -> 451 - i).mapToObj(this::id).toList(), newest);
        assertEquals(newest.reversed(), all("oldest", ""));
    }

    @Test void aSeedShufflesTheWholeDeckAlwaysTheSameWay() {
        add(1, 450);
        List<String> shuffled = all("newest", "uno");
        assertEquals(shuffled, all("newest", "uno"));
        assertNotEquals(shuffled, all("newest", "dos"));
        assertNotEquals(all("newest", ""), shuffled);
        assertEquals(all("oldest", ""), shuffled.stream().sorted().toList());
        // No solo dentro de cada tramo: en el primero hay notas de todo el mazo.
        assertTrue(shuffled.subList(0, 200).stream().anyMatch(note -> note.compareTo(id(100)) < 0));
        assertTrue(shuffled.subList(0, 200).stream().anyMatch(note -> note.compareTo(id(350)) > 0));
    }

    @Test void heavyNotesCutTheChunkAndOneThatDoesNotFitGoesAlone() {
        add(1, 8);
        for (int i = 5; i <= 8; i++) fill(i, 400_000);
        fill(3, 1_500_000);
        assertEquals(List.of(id(8), id(7)), ids(chunk(0)));
        assertEquals(2L, chunk(0).next());
        assertEquals(List.of(id(6), id(5), id(4)), ids(chunk(2)));
        assertEquals(List.of(id(3)), ids(chunk(5)));
        assertEquals(List.of(id(2), id(1)), ids(chunk(6)));
        for (String seed : List.of("", "a", "b")) assertEquals(8, all("newest", seed).stream().distinct().count());
        assertEquals(8, all("newest", "a").size());
    }
}
