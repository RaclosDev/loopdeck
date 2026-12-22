package com.loopdeck.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.ZoneId;

/** {@link StudyDay} en la zona horaria configurada ({@code loopdeck.study.zone}). */
@Component
public class StudyCalendar {
    static final String DEFAULT_ZONE = "Europe/Madrid";

    private final ZoneId zone;

    public StudyCalendar(@Value("${loopdeck.study.zone:" + DEFAULT_ZONE + "}") String zone) {
        this.zone = ZoneId.of(zone);
    }

    Instant dayStart(Instant now) { return StudyDay.startOf(now, zone); }

    /** Hasta aquí, sin incluirlo, llega lo que toca repasar hoy. */
    Instant dayEnd(Instant now) { return StudyDay.endOf(now, zone); }

    long daysBetween(Instant from, Instant to) { return StudyDay.daysBetween(from, to, zone); }

    Instant plusDays(Instant from, long days) { return StudyDay.plusDays(from, days, zone); }
}
