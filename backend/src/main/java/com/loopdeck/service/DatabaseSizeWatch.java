package com.loopdeck.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Avisa al dueño cuando la base de datos se acerca a llenarse. Los topes son por cuenta y crear cuentas es gratis, así
 * que ninguno protege el total. Mira una vez al día, junto a las purgas, y al arrancar, por si a esa hora el servidor
 * estaba dormido. Avisa como mucho una vez por semana, aunque se reinicie.
 */
@Component
public class DatabaseSizeWatch {
    private static final Logger log = LoggerFactory.getLogger(DatabaseSizeWatch.class);
    private static final long MB = 1024L * 1024;

    private final JdbcTemplate jdbc;
    private final ApplicationEventPublisher events;
    private final long thresholdMb;

    public DatabaseSizeWatch(JdbcTemplate jdbc, ApplicationEventPublisher events, @Value("${alert.database-mb:400}") long thresholdMb) {
        this.jdbc = jdbc;
        this.events = events;
        this.thresholdMb = thresholdMb;
    }

    @EventListener(ApplicationReadyEvent.class)
    @Scheduled(cron = "0 1 4 * * *", zone = "Europe/Madrid")
    public void check() {
        if (thresholdMb <= 0) return;
        try {
            compareWithThreshold();
        } catch (DataAccessException e) {
            // Al arrancar, un fallo aquí no debe impedir que el servidor atienda.
            log.warn("No se pudo mirar el tamaño de la base de datos: {}", e.getClass().getSimpleName());
        }
    }

    private void compareWithThreshold() {
        Long bytes = jdbc.queryForObject("SELECT pg_database_size(current_database())", Long.class);
        if (bytes == null || bytes < thresholdMb * MB) return;
        boolean firstThisWeek = jdbc.update("INSERT INTO owner_notices(kind, sent_at) VALUES ('database-size', now()) "
            + "ON CONFLICT (kind) DO UPDATE SET sent_at = now() WHERE owner_notices.sent_at < now() - interval '7 days'") == 1;
        if (firstThisWeek) {
            events.publishEvent(new FailureAlerts.Notice("La base de datos de LoopDeck ocupa " + bytes / MB + " MB",
                "La base de datos ocupa " + bytes / MB + " MB y el aviso está puesto en " + thresholdMb
                    + " MB (DB_SIZE_ALERT_MB). Si se llena, deja de poder guardarse nada."));
        }
    }
}
