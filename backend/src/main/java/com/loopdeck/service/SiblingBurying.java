package com.loopdeck.service;

import com.loopdeck.repository.CardRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.ZoneId;

/**
 * Entierra las tarjetas hermanas (de la misma nota) de la que se acaba de repasar, para que no salgan seguidas
 * el mismo día, y las devuelve al empezar el siguiente día de estudio. Solo se entierran las nuevas y las de
 * repaso: las que están en aprendizaje siguen su calendario y las suspendidas no se tocan.
 */
@Component
public class SiblingBurying {
    private final CardRepository cards;
    private final ZoneId zone;
    /** Inicio del último día de estudio para el que ya se devolvieron las enterradas. */
    private volatile Instant unburiedFor = Instant.MIN;

    public SiblingBurying(CardRepository cards, @Value("${loopdeck.study.zone:Europe/Madrid}") String zone) {
        this.cards = cards;
        this.zone = ZoneId.of(zone);
    }

    /**
     * Entierra las hermanas de {@code cardId}; se llama dentro de la transacción del repaso. Una respuesta dada sin
     * conexión en un día de estudio anterior ya no entierra nada: el día en que debían esperar ha pasado.
     */
    public int buryAfterReview(String noteId, String cardId, Instant reviewedAt) {
        if (reviewedAt.isBefore(StudyDay.startOf(Instant.now(), zone))) return 0;
        return cards.burySiblings(noteId, cardId, reviewedAt);
    }

    /**
     * Devuelve las enterradas antes del inicio del día de estudio actual. Corre una vez al día, al empezar el día
     * de estudio y junto a las demás purgas, para despertar la base de datos (Neon) una sola vez al día. Si a esa
     * hora el servidor estaba dormido o reiniciándose, lo hace {@link #catchUp} con la primera petición del día.
     */
    @Scheduled(cron = "0 0 4 * * *", zone = "${loopdeck.study.zone:Europe/Madrid}")
    @Transactional
    public int unburyForNewStudyDay() {
        return unburyForNewStudyDay(Instant.now());
    }

    @Transactional
    public int unburyForNewStudyDay(Instant now) {
        return cards.unburyBefore(StudyDay.startOf(now, zone));
    }

    /** Dice si ya empezó un día de estudio para el que este proceso no ha devuelto las enterradas. */
    public boolean needsCatchUp(Instant now) {
        return unburiedFor.isBefore(StudyDay.startOf(now, zone));
    }

    /** Devuelve las enterradas si nadie lo ha hecho aún en este día de estudio. Repetirlo no tiene efecto. */
    @Transactional
    public void catchUp(Instant now) {
        Instant dayStart = StudyDay.startOf(now, zone);
        cards.unburyBefore(dayStart);
        unburiedFor = dayStart;
    }
}
