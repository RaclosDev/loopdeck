package com.loopdeck.service;

import com.loopdeck.TestcontainersConfiguration;
import com.loopdeck.exception.InvalidInputException;
import com.loopdeck.exception.RejectedInputException;
import com.loopdeck.model.Card;
import com.loopdeck.repository.CardRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Límite de tarjetas nuevas al día: lo que se anuncia es lo que sale, en todas partes. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class NewCardQuotaIntegrationTest {
    @Autowired CardService cards;
    @Autowired DeckService decks;
    @Autowired StudyPreparationService preparation;
    @Autowired StudyReviewService study;
    @Autowired StudyCalendars calendars;
    @Autowired CardRepository cardRepository;
    @Autowired JdbcTemplate jdbc;
    String owner, deckId;

    @BeforeEach void seed() {
        owner = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(id,email,name) VALUES (?,?,?)", owner, owner + "@example.invalid", "Cupo");
        deckId = decks.createDeck(owner, new DeckService.CreateDeckRequest("Mazo", "", null)).getId();
    }
    @AfterEach void clean() { jdbc.update("DELETE FROM users WHERE id = ?", owner); }

    void add(int notes, String type) {
        for (int i = 0; i < notes; i++)
            cards.createNote(owner, new CardService.CreateNoteRequest(deckId, type, "{\"front\":\"f" + i + "\",\"back\":\"b\"}", ""));
    }
    static String key() { return UUID.randomUUID().toString(); }
    Set<String> batch(int limit, String order) {
        return cards.getStudyBatch(owner, deckId, limit, order).items().stream().map(item -> item.card().getId()).collect(Collectors.toSet());
    }

    /** Los tres sitios que dicen cuántas nuevas hay, y la cola entera, que tiene que traer justo esas. */
    void expectNew(int expected) {
        assertEquals(expected, decks.getDeckStats(owner).get(deckId).newCount(), "recuento de los mazos");
        for (String order : List.of("new_first", "review_first", "mixed")) {
            var batch = cards.getStudyBatch(owner, deckId, 100, order);
            assertEquals(expected, batch.counts().newCount(), "recuento de la tanda");
            assertEquals(expected, batch.items().stream().filter(item -> "new".equals(item.card().getState())).count(), "nuevas de la tanda");
            assertFalse(batch.hasMore());
            var prepared = preparation.prepare(owner, List.of(deckId), order).get(deckId).batch();
            assertEquals(expected, prepared.counts().newCount(), "recuento de lo preparado");
            assertEquals(Math.min(2, prepared.counts().pending()), prepared.items().size());
            assertEquals(prepared.counts().pending() > 2, prepared.hasMore());
        }
    }

    @Test void onlyTheNewCardsOfTodayAreOfferedAndAnsweringOrUndoingThemKeepsEveryCountInStep() {
        add(8, "basic");
        expectNew(8);
        assertEquals(3, decks.limitNewCards(owner, deckId, 3).getNewPerDay());
        expectNew(3);

        String first = batch(1, "new_first").iterator().next(), review = key();
        study.review(owner, first, 4, 0, review);
        expectNew(2);
        study.restore(owner, first, review, null);
        expectNew(3);

        for (String card : batch(100, "mixed")) study.review(owner, card, 4, 0, key());
        expectNew(0);
        assertEquals(8, decks.getDeckStats(owner).get(deckId).totalCount());

        decks.limitNewCards(owner, deckId, 5);
        expectNew(2);
        decks.limitNewCards(owner, deckId, 1);
        expectNew(0);
        assertNull(decks.limitNewCards(owner, deckId, null).getNewPerDay());
        expectNew(5);
    }

    @Test void aSessionInRandomOrderNeverSeesMoreNewCardsThanTheLimit() {
        add(12, "basic");
        decks.limitNewCards(owner, deckId, 4);
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < 10; i++) seen.addAll(batch(2, "mixed"));
        assertEquals(4, seen.size());
    }

    @Test void theTwoSidesOfACardDoNotComeOnTheSameDay() {
        add(6, "reverse");
        decks.limitNewCards(owner, deckId, 4);
        expectNew(4);
        for (String card : batch(100, "new_first")) study.review(owner, card, 4, 0, key());
        expectNew(0);
    }

    @Test void whatWasStartedOnAnotherDayDoesNotCountAndDueReviewsAreNeverHeldBack() {
        add(6, "basic");
        List<Card> all = cardRepository.findByDeckId(deckId);
        Instant yesterday = calendars.of(owner).dayStart(Instant.now()).minus(Duration.ofHours(2));
        // Llegan hoy, respondidas ayer sin conexión.
        for (Card card : all.subList(0, 3)) study.review(owner, card.getId(), 4, 0, key(), null, null, yesterday);
        decks.limitNewCards(owner, deckId, 1);
        for (Card card : all.subList(0, 3)) {
            Card due = cardRepository.findById(card.getId()).orElseThrow();
            due.setState("review"); due.setDue(Instant.now().minusSeconds(60)); due.setIntervalDays(3.0);
            cardRepository.save(due);
        }
        expectNew(1);
        var batch = cards.getStudyBatch(owner, deckId, 100, "review_first");
        assertEquals(3, batch.counts().reviewCount());
        assertEquals(4, batch.items().size());
    }

    @Test void decksWithAndWithoutALimitArePreparedTogether() {
        add(5, "basic");
        String limited = deckId;
        deckId = decks.createDeck(owner, new DeckService.CreateDeckRequest("Sin límite", "", null)).getId();
        add(5, "basic");
        decks.limitNewCards(owner, limited, 1);
        var prepared = preparation.prepare(owner, List.of(limited, deckId), "mixed");
        assertEquals(1, prepared.get(limited).batch().items().size());
        assertFalse(prepared.get(limited).batch().hasMore());
        assertEquals(2, prepared.get(deckId).batch().items().size());
        assertTrue(prepared.get(deckId).batch().hasMore());
        assertEquals(5, prepared.get(deckId).batch().counts().newCount());
    }

    @Test void renamingKeepsTheLimitAndOnlyTheOwnerCanSetAReasonableOne() {
        decks.limitNewCards(owner, deckId, 20);
        assertEquals(20, decks.updateDeck(owner, deckId, new DeckService.UpdateDeckRequest("Otro", "")).getNewPerDay());
        assertThrows(RejectedInputException.class, () -> decks.limitNewCards(key(), deckId, 10));
        assertThrows(InvalidInputException.class, () -> decks.limitNewCards(owner, deckId, 0));
        assertThrows(InvalidInputException.class, () -> decks.limitNewCards(owner, deckId, 1000));
    }
}
