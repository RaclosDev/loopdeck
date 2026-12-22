package com.loopdeck.service;

import com.loopdeck.repository.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.ZoneId;

/**
 * El calendario de estudio de cada cuenta: el de la zona horaria que ha mandado su dispositivo o, si no ha mandado
 * ninguna, el de {@code loopdeck.study.zone}. Con la misma para todos, el día cambiaba a media tarde en América y
 * una tarjeta «para mañana» volvía a los pocos minutos.
 */
@Component
public class StudyCalendars {
    private final UserRepository users;
    private final StudyCalendar byDefault;

    public StudyCalendars(UserRepository users, @Value("${loopdeck.study.zone:Europe/Madrid}") String zone) {
        this.users = users;
        this.byDefault = new StudyCalendar(ZoneId.of(zone));
    }

    public StudyCalendar of(String userId) {
        return users.findTimeZone(userId).map(zone -> new StudyCalendar(ZoneId.of(zone))).orElse(byDefault);
    }

    static boolean isZone(String zone) {
        return zone != null && ZoneId.getAvailableZoneIds().contains(zone);
    }
}
