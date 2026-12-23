package com.loopdeck.service;

import com.loopdeck.TestcontainersConfiguration;
import com.loopdeck.repository.CardRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class ActivityIntegrationTest {
    /** Martes 10 de marzo de 2026, 12:00 en Madrid. */
    static final Instant NOW = Instant.parse("2026-03-10T11:00:00Z");

    @Autowired ActivityService activity;
    @Autowired CardService cards;
    @Autowired DeckService decks;
    @Autowired CardRepository cardRepository;
    @Autowired JdbcTemplate jdbc;
    String owner, other;

    @BeforeEach void seed() { owner = user("Europe/Madrid"); other = user("Europe/Madrid"); }
    @AfterEach void clean() { jdbc.update("DELETE FROM users WHERE id IN (?,?)", owner, other); }

    String user(String zone) {
        String id = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(id,email,name,time_zone) VALUES (?,?,?,?)", id, id + "@example.invalid", "Actividad", zone);
        return id;
    }
    String card(String user) {
        String deck = decks.createDeck(user, new DeckService.CreateDeckRequest("Mazo", "", null)).getId();
        var note = cards.createNote(user, new CardService.CreateNoteRequest(deck, "basic", "{\"front\":\"f\",\"back\":\"b\"}", ""));
        return cardRepository.findByNoteId(note.getId()).get(0).getId();
    }
    void review(String card, String at, int rating, boolean undone) {
        jdbc.update("INSERT INTO reviews(id,card_id,rating,reviewed_at,undone) VALUES (?,?,?,?,?)", UUID.randomUUID().toString(), card, rating,
                LocalDateTime.ofInstant(Instant.parse(at), ZoneOffset.UTC), undone);
    }

    @Test void aNewAccountHasSevenEmptyDaysAndNoAccuracy() {
        var result = activity.of(owner, NOW);
        assertEquals(0, result.streak());
        assertNull(result.accuracy());
        assertEquals(7, result.days().size());
        assertEquals(LocalDate.of(2026, 3, 4), result.days().getFirst().date());
        assertEquals(LocalDate.of(2026, 3, 10), result.days().getLast().date());
        assertEquals(0, result.days().stream().mapToLong(ActivityService.Day::reviews).sum());
    }

    @Test void theStreakSurvivesUntilTheDayEndsAndLateNightsCountForThePreviousDay() {
        String card = card(owner);
        review(card, "2026-03-10T02:30:00Z", 3, false); // 3:30 del martes: todavía es el lunes 9
        review(card, "2026-03-08T10:00:00Z", 1, false);
        review(card, "2026-03-06T10:00:00Z", 3, false); // el 7 no se repasó
        var beforeStudying = activity.of(owner, NOW);
        assertEquals(2, beforeStudying.streak());
        assertEquals(List.of(0L, 0L, 1L, 0L, 1L, 1L, 0L), beforeStudying.days().stream().map(ActivityService.Day::reviews).toList());

        review(card, "2026-03-10T10:00:00Z", 4, false);
        assertEquals(3, activity.of(owner, NOW).streak());
        // Dos días sin repasar rompen la racha.
        assertEquals(0, activity.of(owner, NOW.plusSeconds(2 * 86_400)).streak());
    }

    @Test void accuracyCoversThirtyDaysAndIgnoresUndoneReviewsAndOtherAccounts() {
        String card = card(owner);
        review(card, "2026-03-09T10:00:00Z", 3, false);
        review(card, "2026-03-09T10:01:00Z", 2, false);
        review(card, "2026-03-09T10:02:00Z", 1, false);
        review(card, "2026-03-09T10:03:00Z", 1, true);
        review(card, "2026-01-01T10:00:00Z", 1, false);
        review(card(other), "2026-03-09T10:00:00Z", 1, false);
        var result = activity.of(owner, NOW);
        assertEquals(67, result.accuracy());
        assertEquals(3, result.days().get(5).reviews());
    }

    @Test void saysWhetherAnyCardOfTheAccountHasBeenFailed() {
        String mine = card(owner);
        jdbc.update("UPDATE cards SET lapses = 2 WHERE id = ?", card(other));
        assertFalse(activity.of(owner, NOW).failed());
        jdbc.update("UPDATE cards SET lapses = 1 WHERE id = ?", mine);
        assertTrue(activity.of(owner, NOW).failed());
        jdbc.update("UPDATE cards SET suspended = true WHERE id = ?", mine);
        assertFalse(activity.of(owner, NOW).failed(), "la de un hueco quitado no cuenta");
    }

    @Test void daysFollowTheTimeZoneOfTheAccount() {
        review(card(owner), "2026-03-10T05:00:00Z", 3, false);
        assertEquals(1, activity.of(owner, NOW).days().getLast().reviews());
        jdbc.update("UPDATE users SET time_zone = 'America/Bogota' WHERE id = ?", owner);
        // En Bogotá era medianoche: cuenta para el día anterior.
        assertEquals(1, activity.of(owner, NOW).days().get(5).reviews());
    }
}
