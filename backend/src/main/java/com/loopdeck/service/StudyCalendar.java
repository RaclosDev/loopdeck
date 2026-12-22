package com.loopdeck.service;

import java.time.Instant;
import java.time.ZoneId;

/** {@link StudyDay} en una zona horaria: la de quien estudia ({@link StudyCalendars}). */
public record StudyCalendar(ZoneId zone) {

    Instant dayStart(Instant now) { return StudyDay.startOf(now, zone); }

    /** Hasta aquí, sin incluirlo, llega lo que toca repasar hoy. */
    Instant dayEnd(Instant now) { return StudyDay.endOf(now, zone); }

    long daysBetween(Instant from, Instant to) { return StudyDay.daysBetween(from, to, zone); }

    Instant plusDays(Instant from, long days) { return StudyDay.plusDays(from, days, zone); }
}
