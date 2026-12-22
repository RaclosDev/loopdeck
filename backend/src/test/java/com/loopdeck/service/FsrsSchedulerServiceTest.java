package com.loopdeck.service;

import com.loopdeck.model.Card;
import com.loopdeck.repository.ReviewRepository;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class FsrsSchedulerServiceTest {
    private static final StudyCalendar MADRID = new StudyCalendar(java.time.ZoneId.of("Europe/Madrid"));

    @Test
    void previewReturnsAllFourServerOwnedOptionsForANewCard() {
        ReviewRepository reviews = mock(ReviewRepository.class);
        when(reviews.findByCardIdInAndUndoneFalseOrderByReviewedAtAsc(List.of("card-1"))).thenReturn(List.of());
        FsrsSchedulerService scheduler = new FsrsSchedulerService(reviews);
        Card card = new Card();
        card.setId("card-1");
        card.setState("new");
        card.setLearningStep(0);

        var options = scheduler.preview(card, Instant.now(), MADRID);

        assertEquals(4, options.size());
        assertTrue(options.get(1).endsWith("m"));
        assertTrue(options.get(2).endsWith("m"));
        assertTrue(options.get(3).endsWith("m") || options.get(3).endsWith("h"));
        assertTrue(options.get(4).endsWith("d"));
    }

    /** Con los pesos por defecto de py-fsrs 6.3: estabilidad inicial de 8,2956 días para «Fácil». */
    @Test
    void anEasyNewCardStartsWithTheCurrentFsrs6WeightsAndASavedStateIsKept() {
        FsrsSchedulerService scheduler = new FsrsSchedulerService(mock(ReviewRepository.class));
        Card card = newCard("pesos");
        Instant now = Instant.parse("2026-11-27T11:00:00Z");
        scheduler.apply(card, 4, null, now, MADRID);
        assertEquals(8.2956, fsrs(card).getStability(), 1e-9);
        assertTrue(card.getIntervalDays() >= 7 && card.getIntervalDays() <= 9, "intervalo " + card.getIntervalDays());

        // Un estado guardado con los pesos anteriores se lee tal cual y crece desde él.
        var saved = fsrs(card);
        saved.setStability(40.0);
        card.setFsrsState("FSRS-5:" + saved.toJson());
        scheduler.apply(card, 3, null, now.plus(Duration.ofDays(40)), MADRID);
        assertTrue(fsrs(card).getStability() > 40.0);
    }

    @Test
    void applyPersistsFsrsMemoryStateAndSchedulesTheLearningStep() {
        ReviewRepository reviews = mock(ReviewRepository.class);
        when(reviews.findByCardIdOrderByReviewedAtDesc("card-2")).thenReturn(List.of());
        FsrsSchedulerService scheduler = new FsrsSchedulerService(reviews);
        Card card = new Card();
        card.setId("card-2");
        card.setState("new");
        card.setLearningStep(0);
        Instant before = Instant.now();

        scheduler.apply(card, 3, null, Instant.now(), MADRID);

        assertNotNull(card.getFsrsState());
        assertTrue(card.getFsrsState().startsWith("FSRS-5:"));
        assertFalse(card.getFsrsState().isBlank());
        assertEquals("learning", card.getState());
        assertTrue(Duration.between(before, card.getDue()).toMinutes() >= 9);
        assertTrue(Duration.between(before, card.getDue()).toMinutes() <= 11);
    }

    @Test
    void previewMatchesThePersistedScheduleForTheSameCardAndRating() {
        ReviewRepository reviews = mock(ReviewRepository.class);
        when(reviews.findByCardIdOrderByReviewedAtDesc("card-4")).thenReturn(List.of());
        FsrsSchedulerService scheduler = new FsrsSchedulerService(reviews);
        Card card = new Card();
        card.setId("card-4");
        card.setState("new");
        card.setLearningStep(0);
        scheduler.apply(card, 3, null, Instant.now(), MADRID);
        var preview = scheduler.preview(card, Instant.now(), MADRID);
        Instant before = Instant.now();

        scheduler.apply(card, 3, null, Instant.now(), MADRID);

        long actualMinutes = Duration.between(before, card.getDue()).toMinutes();
        String actual = actualMinutes < 60 ? actualMinutes + "m"
                : actualMinutes < 1440 ? Math.round(actualMinutes / 60.0) + "h"
                : Math.round(actualMinutes / 1440.0) + "d";
        assertEquals(preview.get(3), actual);
    }

    @Test
    void customIntervalOverridesDueDateWithoutDiscardingFsrsMemory() {
        ReviewRepository reviews = mock(ReviewRepository.class);
        when(reviews.findByCardIdOrderByReviewedAtDesc("card-3")).thenReturn(List.of());
        FsrsSchedulerService scheduler = new FsrsSchedulerService(reviews);
        Card card = new Card();
        card.setId("card-3");
        card.setState("new");
        card.setLearningStep(0);
        Instant before = Instant.now();

        scheduler.apply(card, 3, 90, Instant.now(), MADRID);

        assertNotNull(card.getFsrsState());
        long minutes = Duration.between(before, card.getDue()).toMinutes();
        assertTrue(minutes >= 89 && minutes <= 90);
        // Menos de un día: sigue en aprendizaje, como tras un «Bien» normal.
        assertEquals("learning", card.getState());
    }

    @Test
    void customIntervalOfDaysIsARealGoodReviewThatGraduatesTheCardAndKeepsTheChosenDate() {
        ReviewRepository reviews = mock(ReviewRepository.class);
        FsrsSchedulerService scheduler = new FsrsSchedulerService(reviews);
        Card custom = newCard("card-5");
        Card normal = newCard("card-5");
        Instant before = Instant.now();

        scheduler.apply(custom, 3, 7 * 1440, Instant.now(), MADRID);
        scheduler.apply(normal, 3, null, Instant.now(), MADRID);

        var memory = fsrs(custom);
        var reference = fsrs(normal);
        // Misma memoria que un «Bien»: la estabilidad y la dificultad no se descartan.
        assertEquals(reference.getStability(), memory.getStability(), 1e-9);
        assertEquals(reference.getDifficulty(), memory.getDifficulty(), 1e-9);
        assertFalse(memory.getLastReview().isBefore(before));
        // La fecha es la elegida y la tarjeta pasa a repaso, sin volver a pasos de minutos.
        assertEquals(io.github.openspacedrepetition.State.REVIEW, memory.getState());
        assertNull(memory.getStep());
        assertEquals("review", custom.getState());
        assertEquals(memory.getDue(), custom.getDue());
        assertEquals(7.0, custom.getIntervalDays(), 0.001);
        assertEquals(1, custom.getRepetitions());
        assertEquals(0, custom.getLapses() == null ? 0 : custom.getLapses());
    }

    @Test
    void customIntervalOnAReviewCardUpdatesMemoryAndTheNextAnswerBuildsOnIt() {
        ReviewRepository reviews = mock(ReviewRepository.class);
        FsrsSchedulerService scheduler = new FsrsSchedulerService(reviews);
        Card card = newCard("card-6");
        scheduler.apply(card, 4, null, Instant.now(), MADRID);
        var start = fsrs(card);
        assertEquals(io.github.openspacedrepetition.State.REVIEW, start.getState());
        // Simula que el repaso anterior fue hace 10 días, para que el siguiente sea un repaso real a distancia.
        start.setLastReview(Instant.now().minus(Duration.ofDays(10)));
        start.setDue(Instant.now());
        card.setFsrsState("FSRS-5:" + start.toJson());

        scheduler.apply(card, 3, 30 * 1440, Instant.now(), MADRID);

        var afterCustom = fsrs(card);
        // El repaso cuenta: la estabilidad se recalcula a partir de la anterior y el último repaso avanza.
        assertNotEquals(start.getStability(), afterCustom.getStability());
        assertFalse(afterCustom.getLastReview().isBefore(start.getLastReview()));
        assertEquals("review", card.getState());
        assertEquals(30.0, card.getIntervalDays(), 0.001);
        assertEquals(2, card.getRepetitions());

        // El siguiente botón parte del estado guardado, no de cero.
        var preview = scheduler.preview(card, Instant.now(), MADRID);
        assertEquals(4, preview.size());
        scheduler.apply(card, 3, null, Instant.now(), MADRID);
        assertEquals(3, card.getRepetitions());
        assertEquals("review", card.getState());
    }

    private static Card newCard(String id) {
        Card card = new Card();
        card.setId(id);
        card.setState("new");
        card.setLearningStep(0);
        return card;
    }

    private static io.github.openspacedrepetition.Card fsrs(Card card) {
        return io.github.openspacedrepetition.Card.fromJson(card.getFsrsState().substring("FSRS-5:".length()));
    }

    @Test
    void fuzzRangeUsesTheCorrectBandsAndNeverShrinksBelowTwoDays() {
        // Intervalo 10: delta = 1 + 0.15 * (7 - 2.5) + 0.1 * (10 - 7) = 1.975 -> [8, 12]
        assertArrayEquals(new int[]{8, 12}, FsrsSchedulerService.fuzzRange(10, 36500));
        // Intervalo 30: delta = 1 + 0.675 + 1.3 + 0.05 * 10 = 3.475 -> [27, 33]
        assertArrayEquals(new int[]{27, 33}, FsrsSchedulerService.fuzzRange(30, 36500));
        // Intervalo 3: delta = 1.075 -> [2, 4]
        assertArrayEquals(new int[]{2, 4}, FsrsSchedulerService.fuzzRange(3, 36500));
        // El máximo respeta el intervalo máximo
        assertEquals(36500, FsrsSchedulerService.fuzzRange(36500, 36500)[1]);
    }

    @Test
    void fuzzedDaysTruncatesInsteadOfRoundingUpAndStaysInsideTheRange() {
        assertEquals(8, FsrsSchedulerService.fuzzedDays(10, 0.0, 36500));
        assertEquals(12, FsrsSchedulerService.fuzzedDays(10, 0.999999, 36500));
        // 0.5 * 5 + 8 = 10.5 -> 10 (redondear daría 11)
        assertEquals(10, FsrsSchedulerService.fuzzedDays(10, 0.5, 36500));
        // Por debajo de 3 días no hay fuzz
        assertEquals(2, FsrsSchedulerService.fuzzedDays(2, 0.9, 36500));
        for (int interval = 3; interval < 400; interval++) {
            int[] range = FsrsSchedulerService.fuzzRange(interval, 36500);
            for (double r : new double[]{0.0, 0.25, 0.5, 0.75, 0.9999}) {
                int days = FsrsSchedulerService.fuzzedDays(interval, r, 36500);
                assertTrue(days >= range[0] && days <= range[1], interval + " -> " + days);
            }
        }
    }

    @Test
    void scheduledIntervalsInReviewStayWithinTheFuzzRangeAndMatchThePreview() {
        ReviewRepository reviews = mock(ReviewRepository.class);
        FsrsSchedulerService scheduler = new FsrsSchedulerService(reviews);
        Card card = new Card();
        card.setId("card-fuzz");
        card.setState("review");
        card.setIntervalDays(30.0);
        card.setDue(Instant.now());
        card.setLearningStep(0);
        card.setRepetitions(7);

        var preview = scheduler.preview(card, Instant.now(), MADRID);
        scheduler.apply(card, 4, null, Instant.now(), MADRID);

        // La previsualización y el guardado usan la misma semilla y dan el mismo intervalo
        assertEquals(preview.get(4), Math.round(Duration.between(Instant.now(), card.getDue()).toMinutes() / 1440.0) + "d");
        assertTrue(Duration.between(Instant.now(), card.getDue()).toDays() >= 2);
    }

    @Test
    void legacyReviewCardKeepsItsIntervalInsteadOfJumpingToSixtyDays() {
        ReviewRepository reviews = mock(ReviewRepository.class);
        FsrsSchedulerService scheduler = new FsrsSchedulerService(reviews);
        Instant now = Instant.now();
        Card card = new Card();
        card.setId("legacy-1");
        card.setState("review");
        card.setIntervalDays(3.0);
        card.setDue(now);
        card.setLearningStep(0);
        card.setCreatedAt(now.minus(Duration.ofDays(3)));

        scheduler.apply(card, 3, null, Instant.now(), MADRID);

        long days = Duration.between(now, card.getDue()).toDays();
        assertTrue(days >= 2 && days <= 12, "esperaba un intervalo cercano a 3-8 días y fue " + days);
        assertEquals("review", card.getState());
    }

    @Test
    void legacyRelearningCardKeepsRelearning() {
        ReviewRepository reviews = mock(ReviewRepository.class);
        FsrsSchedulerService scheduler = new FsrsSchedulerService(reviews);
        Card card = new Card();
        card.setId("legacy-2");
        card.setState("relearning");
        card.setIntervalDays(5.0);
        card.setDue(Instant.now());
        card.setLearningStep(0);

        scheduler.apply(card, 1, null, Instant.now(), MADRID);

        assertEquals("relearning", card.getState());
        assertTrue(Duration.between(Instant.now(), card.getDue()).toMinutes() <= 11);
    }

    /** Tarjeta en repaso, contestada por última vez en {@code last} y con {@code stability} días de memoria. */
    private static Card reviewedAt(String id, Instant last, double stability) {
        var memory = io.github.openspacedrepetition.Card.builder().cardId(1).due(last.plus(Duration.ofDays((long) stability))).build();
        memory.setState(io.github.openspacedrepetition.State.REVIEW);
        memory.setStep(null);
        memory.setStability(stability);
        memory.setDifficulty(5.0);
        memory.setLastReview(last);
        Card card = newCard(id);
        card.setState("review");
        card.setFsrsState("FSRS-5:" + memory.toJson());
        return card;
    }

    @Test
    void reviewingInTheMorningWhatWasStudiedLastNightCountsAsOneDayAndNotAsTheSameDay() {
        FsrsSchedulerService scheduler = new FsrsSchedulerService(mock(ReviewRepository.class));
        Instant lastNight = Instant.parse("2026-11-27T21:00:00Z"); // 22:00 en Madrid
        Instant morning = Instant.parse("2026-11-28T07:00:00Z");   // 08:00, solo 10 horas después
        Card card = reviewedAt("noche", lastNight, 3.0);
        Card wholeDay = reviewedAt("noche", lastNight, 3.0);
        Card sameNight = reviewedAt("noche", lastNight, 3.0);

        scheduler.apply(card, 3, null, morning, MADRID);
        scheduler.apply(wholeDay, 3, null, lastNight.plus(Duration.ofHours(24)), MADRID);
        scheduler.apply(sameNight, 3, null, Instant.parse("2026-11-28T01:00:00Z"), MADRID);

        assertEquals(fsrs(wholeDay).getStability(), fsrs(card).getStability(), 1e-9);
        assertNotEquals(fsrs(sameNight).getStability(), fsrs(card).getStability(), 1e-6);
        assertEquals(morning, fsrs(card).getLastReview());
    }

    @Test
    void reviewIntervalsAreWholeStudyDaysInTheButtonAndInTheCardAlsoAcrossAClockChange() {
        FsrsSchedulerService scheduler = new FsrsSchedulerService(mock(ReviewRepository.class));
        var madrid = java.time.ZoneId.of("Europe/Madrid");
        Instant at = Instant.parse("2026-10-24T02:30:00Z"); // 04:30, la víspera del cambio de hora
        for (int rating = 2; rating <= 4; rating++) {
            for (double stability : new double[] {1, 2, 5, 40}) {
                Card card = reviewedAt("cambio", at.minus(Duration.ofDays((long) stability)), stability);
                String announced = scheduler.previewAll(List.of(card), at, MADRID).get("cambio").get(rating);
                scheduler.apply(card, rating, null, at, MADRID);
                long days = StudyDay.daysBetween(at, card.getDue(), madrid);
                assertTrue(days >= 1);
                assertEquals(announced, days + "d");
                assertEquals(days, card.getIntervalDays());
                assertEquals(java.time.LocalTime.of(4, 30), card.getDue().atZone(madrid).toLocalTime());
            }
        }
    }

    @Test
    void learningStepsKeepCountingMinutesEvenWhenTheStudyDayChanges() {
        FsrsSchedulerService scheduler = new FsrsSchedulerService(mock(ReviewRepository.class));
        Instant justBefore = Instant.parse("2026-11-28T02:55:00Z"), justAfter = Instant.parse("2026-11-28T03:05:00Z");
        Card acrossTheCut = newCard("paso"), sameDay = newCard("paso");
        scheduler.apply(acrossTheCut, 3, null, justBefore, MADRID);
        scheduler.apply(acrossTheCut, 3, null, justAfter, MADRID);
        scheduler.apply(sameDay, 3, null, justBefore.plus(Duration.ofHours(5)), MADRID);
        scheduler.apply(sameDay, 3, null, justAfter.plus(Duration.ofHours(5)), MADRID);

        assertEquals(fsrs(sameDay).getStability(), fsrs(acrossTheCut).getStability(), 1e-9);
    }

    @Test
    void aCardForgottenEightTimesAfterLearningItIsMarkedAsDifficult() {
        FsrsSchedulerService scheduler = new FsrsSchedulerService(mock(ReviewRepository.class));
        Card card = new Card();
        card.setId("card-leech");
        card.setState("new");
        for (int lapse = 1; lapse <= 8; lapse++) {
            while (!"review".equals(card.getState())) scheduler.apply(card, 4, null, Instant.now(), MADRID);
            assertNotEquals(Boolean.TRUE, card.isLeech(), "con " + (lapse - 1) + " olvidos");
            scheduler.apply(card, 1, null, Instant.now(), MADRID);
            assertEquals(lapse, card.getLapses());
        }
        assertEquals(Boolean.TRUE, card.isLeech());
    }
}
