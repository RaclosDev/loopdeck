package com.loopdeck.service;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;

/**
 * Día de estudio: empieza a las 4:00 de la hora local, no a medianoche, para que repasar de madrugada cuente
 * como el día anterior. Las tarjetas hermanas enterradas vuelven al empezar el siguiente día de estudio, y las de
 * repaso se cuentan en días de estudio completos: los cálculos van por fecha local, así que el cambio de hora
 * (días de 23 o 25 horas) no los adelanta ni los atrasa.
 */
final class StudyDay {
    static final int START_HOUR = 4;

    private StudyDay() {}

    /** Fecha del día de estudio al que pertenece {@code instant} en la zona indicada. */
    static LocalDate dateOf(Instant instant, ZoneId zone) {
        ZonedDateTime local = instant.atZone(zone);
        return local.getHour() < START_HOUR ? local.toLocalDate().minusDays(1) : local.toLocalDate();
    }

    /** Instante en que empieza el día de estudio {@code date}. */
    private static Instant startOf(LocalDate date, ZoneId zone) {
        return date.atTime(LocalTime.of(START_HOUR, 0)).atZone(zone).toInstant();
    }

    /** Instante en que empezó el día de estudio al que pertenece {@code now} en la zona indicada. */
    static Instant startOf(Instant now, ZoneId zone) {
        return startOf(dateOf(now, zone), zone);
    }

    /** Instante en que acaba ese día de estudio, que es cuando empieza el siguiente. */
    static Instant endOf(Instant now, ZoneId zone) {
        return startOf(dateOf(now, zone).plusDays(1), zone);
    }

    /** Días de estudio entre dos instantes; 0 si son del mismo día y nunca negativo. */
    static long daysBetween(Instant from, Instant to, ZoneId zone) {
        return Math.max(0, ChronoUnit.DAYS.between(dateOf(from, zone), dateOf(to, zone)));
    }

    /** La misma hora local {@code days} días después: siempre cae {@code days} días de estudio más tarde. */
    static Instant plusDays(Instant from, long days, ZoneId zone) {
        return from.atZone(zone).plusDays(days).toInstant();
    }
}
