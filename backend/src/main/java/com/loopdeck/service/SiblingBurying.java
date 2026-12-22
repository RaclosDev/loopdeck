package com.loopdeck.service;

import com.loopdeck.repository.CardRepository;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Entierra las tarjetas hermanas (de la misma nota) de la que se acaba de repasar, para que no salgan seguidas
 * el mismo día, y las devuelve al empezar el siguiente día de estudio. Solo se entierran las nuevas y las de
 * repaso: las que están en aprendizaje siguen su calendario y las suspendidas no se tocan.
 *
 * <p>Las devuelve la primera petición de estudio de cada cuenta en su nuevo día, que empieza a las 4:00 de su zona
 * horaria. Una tarea para todas tendría que despertar la base de datos (Neon) a cada hora.
 */
@Component
public class SiblingBurying {
    private static final int MAX_REMEMBERED = 10_000;

    private final CardRepository cards;
    private final StudyCalendars calendars;
    /** Hasta cuándo no hay que volver a mirar cada cuenta: el final de su día de estudio. */
    private final Map<String, Instant> returnedUntil = new ConcurrentHashMap<>();

    public SiblingBurying(CardRepository cards, StudyCalendars calendars) {
        this.cards = cards;
        this.calendars = calendars;
    }

    /**
     * Entierra las hermanas de {@code cardId}; se llama dentro de la transacción del repaso. Una respuesta dada sin
     * conexión en un día de estudio anterior ya no entierra nada: el día en que debían esperar ha pasado.
     */
    int buryAfterReview(String noteId, String cardId, Instant reviewedAt, StudyCalendar calendar) {
        if (reviewedAt.isBefore(calendar.dayStart(Instant.now()))) return 0;
        return cards.burySiblings(noteId, cardId, reviewedAt);
    }

    /** Dice si la cuenta ha empezado un día de estudio en el que aún no se han devuelto sus enterradas. */
    public boolean needsCatchUp(String userId, Instant now) {
        Instant until = returnedUntil.get(userId);
        return until == null || !now.isBefore(until);
    }

    /** Devuelve las que la cuenta enterró antes de su día de estudio actual. Repetirlo no tiene efecto. */
    @Transactional
    public void catchUp(String userId, Instant now) {
        StudyCalendar calendar = calendars.of(userId);
        cards.unburyBefore(userId, calendar.dayStart(now));
        if (returnedUntil.size() >= MAX_REMEMBERED) returnedUntil.clear();
        returnedUntil.put(userId, calendar.dayEnd(now));
    }

    /** Al cambiar de zona, su día puede haber empezado ya. */
    void zoneChanged(String userId) {
        returnedUntil.remove(userId);
    }
}
