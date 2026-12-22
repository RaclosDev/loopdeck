package com.loopdeck.service;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.ZoneId;

import static org.junit.jupiter.api.Assertions.assertEquals;

class StudyDayTest {
    private static final ZoneId MADRID = ZoneId.of("Europe/Madrid");

    @Test
    void theStudyDayStartsAtFourLocalTime() {
        // 12:00 hora de Madrid (CET, UTC+1) del 27 de noviembre: el día empezó a las 4:00 locales (03:00 UTC).
        assertEquals(Instant.parse("2026-11-27T03:00:00Z"), StudyDay.startOf(Instant.parse("2026-11-27T11:00:00Z"), MADRID));
    }

    @Test
    void studyingAtNightStillBelongsToTheSameDay() {
        // 23:00 locales: sigue siendo el día que empezó esa misma mañana.
        assertEquals(Instant.parse("2026-11-27T03:00:00Z"), StudyDay.startOf(Instant.parse("2026-11-27T22:00:00Z"), MADRID));
    }

    @Test
    void theSmallHoursBelongToThePreviousDay() {
        // 02:30 locales del 28: todavía cuenta como el día 27 (empezó el 27 a las 4:00).
        assertEquals(Instant.parse("2026-11-27T03:00:00Z"), StudyDay.startOf(Instant.parse("2026-11-28T01:30:00Z"), MADRID));
    }

    @Test
    void theBoundaryBelongsToTheNewDay() {
        assertEquals(Instant.parse("2026-11-28T03:00:00Z"), StudyDay.startOf(Instant.parse("2026-11-28T03:00:00Z"), MADRID));
        assertEquals(Instant.parse("2026-11-27T03:00:00Z"), StudyDay.startOf(Instant.parse("2026-11-28T02:59:59Z"), MADRID));
    }

    @Test
    void daylightSavingChangesDoNotMoveTheLocalStart() {
        // En verano Madrid es UTC+2: las 4:00 locales son las 02:00 UTC.
        assertEquals(Instant.parse("2026-07-15T02:00:00Z"), StudyDay.startOf(Instant.parse("2026-07-15T10:00:00Z"), MADRID));
        // Día del cambio de hora de otoño (25 de octubre): a las 4:00 locales ya es CET (03:00 UTC).
        assertEquals(Instant.parse("2026-10-25T03:00:00Z"), StudyDay.startOf(Instant.parse("2026-10-25T12:00:00Z"), MADRID));
        // Día del cambio de primavera (29 de marzo): 4:00 locales en CEST son las 02:00 UTC.
        assertEquals(Instant.parse("2026-03-29T02:00:00Z"), StudyDay.startOf(Instant.parse("2026-03-29T12:00:00Z"), MADRID));
    }

    @Test
    void daysAreCountedByStudyDayAndNotByTwentyFourHours() {
        Instant lastNight = Instant.parse("2026-11-27T21:00:00Z"); // 22:00 locales
        assertEquals(0, StudyDay.daysBetween(lastNight, Instant.parse("2026-11-28T02:59:00Z"), MADRID));
        assertEquals(1, StudyDay.daysBetween(lastNight, Instant.parse("2026-11-28T03:00:00Z"), MADRID));
        assertEquals(1, StudyDay.daysBetween(lastNight, Instant.parse("2026-11-28T22:00:00Z"), MADRID));
        assertEquals(0, StudyDay.daysBetween(Instant.parse("2026-11-28T22:00:00Z"), lastNight, MADRID));
    }

    @Test
    void addingDaysLandsExactlyThatManyStudyDaysLaterAcrossBothClockChanges() {
        // 04:30 del 24 de octubre: sumar 24 horas daría las 03:30 del 25, que aún es el mismo día de estudio.
        Instant beforeAutumn = Instant.parse("2026-10-24T02:30:00Z");
        assertEquals(0, StudyDay.daysBetween(beforeAutumn, beforeAutumn.plusSeconds(86_400), MADRID));
        assertEquals(Instant.parse("2026-10-25T03:30:00Z"), StudyDay.plusDays(beforeAutumn, 1, MADRID));
        // Víspera del cambio de primavera, a cualquier hora, también las 02:30 que ese día no existen.
        for (String start : new String[] {"2026-03-28T01:30:00Z", "2026-03-28T02:30:00Z", "2026-03-28T03:00:00Z", "2026-03-28T22:59:00Z", "2026-10-24T01:30:00Z"}) {
            Instant from = Instant.parse(start);
            for (int days = 0; days < 400; days++) assertEquals(days, StudyDay.daysBetween(from, StudyDay.plusDays(from, days, MADRID), MADRID), start);
        }
    }

    @Test
    void theDayEndsWhenTheNextOneStartsEvenIfItLastsTwentyFiveHours() {
        Instant noon = Instant.parse("2026-10-24T12:00:00Z");
        assertEquals(Instant.parse("2026-10-24T02:00:00Z"), StudyDay.startOf(noon, MADRID));
        assertEquals(Instant.parse("2026-10-25T03:00:00Z"), StudyDay.endOf(noon, MADRID));
    }
}
