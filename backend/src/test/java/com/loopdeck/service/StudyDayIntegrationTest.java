package com.loopdeck.service;

import com.loopdeck.TestcontainersConfiguration;
import com.loopdeck.model.Card;
import com.loopdeck.repository.CardRepository;
import com.loopdeck.repository.ReviewRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Colas y recuentos por día de estudio, y repasos que llegan tarde porque se hicieron sin conexión. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class StudyDayIntegrationTest {
    @Autowired CardService cards;
    @Autowired DeckService decks;
    @Autowired StudyPreparationService preparation;
    @Autowired StudyReviewService study;
    @Autowired StudyCalendars calendars;
    @Autowired CardRepository cardRepository;
    @Autowired ReviewRepository reviews;
    @Autowired JdbcTemplate jdbc;
    String owner, deckId;

    @BeforeEach void seed() {
        owner = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(id,email,name) VALUES (?,?,?)", owner, owner + "@example.invalid", "Study day");
        deckId = decks.createDeck(owner, new DeckService.CreateDeckRequest("Mazo", "", null)).getId();
    }
    @AfterEach void clean() { jdbc.update("DELETE FROM users WHERE id = ?", owner); }

    Card card(String type) {
        var note = cards.createNote(owner, new CardService.CreateNoteRequest(deckId, type, "{\"front\":\"f\",\"back\":\"b\"}", ""));
        return cardRepository.findByNoteId(note.getId()).get(0);
    }
    void schedule(Card card, String state, Instant due, double intervalDays) {
        card.setState(state); card.setDue(due); card.setIntervalDays(intervalDays);
        cardRepository.save(card);
    }
    static String key() { return UUID.randomUUID().toString(); }

    @Test void whatIsDueLaterTodayIsOfferedSinceTheMorningInEveryQueueAndCount() {
        Instant dayEnd = calendars.of(owner).dayEnd(Instant.now());
        Card laterToday = card("basic"), tomorrow = card("basic");
        schedule(laterToday, "review", dayEnd.minusMillis(1), 3);
        schedule(tomorrow, "review", dayEnd, 3);

        for (String order : List.of("new_first", "review_first", "mixed")) {
            var batch = cards.getStudyBatch(owner, deckId, 10, order);
            assertEquals(List.of(laterToday.getId()), batch.items().stream().map(item -> item.card().getId()).toList());
            assertEquals(1, batch.counts().reviewCount());
            assertFalse(batch.hasMore());
            assertEquals(1, preparation.prepare(owner, List.of(deckId), order).get(deckId).batch().items().size());
        }
        assertEquals(1, cards.getDueCards(owner, deckId, 10).size());
        assertEquals(1, decks.getDeckStats(owner).get(deckId).reviewCount());
    }

    @Test void learningCardsAndPostponementsUnderADayStillWaitForTheirMinute() {
        // Dentro de un rato, pero siempre antes de que acabe el día de estudio.
        Instant dayEnd = calendars.of(owner).dayEnd(Instant.now());
        Instant soon = Instant.now().plusSeconds(20).isBefore(dayEnd) ? Instant.now().plusSeconds(20) : dayEnd.minusMillis(1);
        schedule(card("basic"), "learning", soon, 0.007);
        schedule(card("basic"), "relearning", soon, 0.007);
        schedule(card("basic"), "review", soon, 60 / 1440.0);

        var prepared = preparation.prepare(owner, List.of(deckId), "new_first").get(deckId);
        assertTrue(prepared.batch().items().isEmpty());
        assertTrue(prepared.validForMs() <= 20_000);
        assertTrue(cards.getDueCards(owner, deckId, 10).isEmpty());
        assertEquals(0, decks.getDeckStats(owner).get(deckId).reviewCount());
    }

    @Test void aLateAnswerIsScheduledFromWhenItWasGivenAndReturnsTheNewIntervals() {
        Card card = card("basic");
        Instant answered = Instant.now().minus(Duration.ofHours(30)).truncatedTo(ChronoUnit.MICROS);
        String id = key();

        var result = study.review(owner, card.getId(), 4, 100, id, null, 0, answered);

        assertEquals(answered, reviews.findById(id).orElseThrow().getReviewedAt());
        assertEquals(calendars.of(owner).plusDays(answered, Math.round(result.card().getIntervalDays())), result.card().getDue());
        assertEquals(4, result.intervals().size());
        assertEquals(result.intervals(), study.review(owner, card.getId(), 4, 100, id, null, 0, answered).intervals());
    }

    @Test void theReturnedIntervalsAreTheOnesTheCardAnnouncesNextTime() {
        Card card = card("basic");
        schedule(card, "review", Instant.now().minusSeconds(60), 30);
        var before = cards.getStudyBatch(owner, deckId, 10, "new_first").items().get(0).intervals();

        var result = study.review(owner, card.getId(), 1, 100, key());

        var failed = cardRepository.findById(card.getId()).orElseThrow();
        failed.setDue(Instant.now().minusSeconds(1));
        cardRepository.save(failed);
        assertEquals(cards.getStudyBatch(owner, deckId, 10, "new_first").items().get(0).intervals(), result.intervals());
        assertFalse(before.equals(result.intervals()));
    }

    @Test void theAnswerTimeIsBoundedToThePresentSevenDaysAndTheLastReview() {
        Card future = card("basic"), old = card("basic"), repeated = card("basic");
        String futureId = key(), oldId = key(), firstId = key(), secondId = key();

        study.review(owner, future.getId(), 3, 100, futureId, null, null, Instant.now().plus(Duration.ofDays(2)));
        assertFalse(reviews.findById(futureId).orElseThrow().getReviewedAt().isAfter(Instant.now()));

        study.review(owner, old.getId(), 3, 100, oldId, null, null, Instant.now().minus(Duration.ofDays(60)));
        Duration age = Duration.between(reviews.findById(oldId).orElseThrow().getReviewedAt(), Instant.now());
        assertTrue(age.compareTo(StudyReviewService.MAX_REVIEW_AGE.plusMinutes(1)) < 0 && age.toDays() == 7, age.toString());

        study.review(owner, repeated.getId(), 3, 100, firstId, null, null, Instant.now().minus(Duration.ofHours(1)));
        study.review(owner, repeated.getId(), 3, 100, secondId, null, null, Instant.now().minus(Duration.ofHours(5)));
        assertTrue(reviews.findById(secondId).orElseThrow().getReviewedAt().isAfter(reviews.findById(firstId).orElseThrow().getReviewedAt()));
    }

    @Test void anAnswerFromAPreviousStudyDayDoesNotBuryTheSiblingToday() {
        Card card = card("reverse");
        study.review(owner, card.getId(), 3, 100, key(), null, null, Instant.now().minus(Duration.ofHours(26)));
        assertTrue(cardRepository.findByNoteId(card.getNoteId()).stream().noneMatch(Card::isBuried));

        study.review(owner, card.getId(), 3, 100, key());
        assertEquals(1, cardRepository.findByNoteId(card.getNoteId()).stream().filter(Card::isBuried).count());
    }
}
