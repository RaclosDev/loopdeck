package com.loopdeck.service;

import com.loopdeck.exception.TooManyRequestsException;
import com.loopdeck.security.SlidingWindowLimiter;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;

/**
 * Denuncias de respuestas de la IA. Se guardan en la base de datos, donde las lee el dueño de la aplicación, que recibe
 * un aviso sin el contenido: ni el correo ni el registro llevan lo que alguien ha escrito.
 */
@Service
public class AiReports {
    static final int REPORTS_PER_HOUR = 10;
    static final int RETENTION_DAYS = 180;

    public record Report(String message, String reason, Instant createdAt) {}

    private final JdbcTemplate jdbc;
    private final ApplicationEventPublisher events;
    private final SlidingWindowLimiter pace = new SlidingWindowLimiter(60 * 60_000L);

    public AiReports(JdbcTemplate jdbc, ApplicationEventPublisher events) {
        this.jdbc = jdbc;
        this.events = events;
    }

    public void report(String userId, String message, String reason) {
        if (!pace.tryAcquire(userId, REPORTS_PER_HOUR, System.currentTimeMillis())) {
            throw new TooManyRequestsException("Has enviado muchas denuncias seguidas. Inténtalo de nuevo más tarde");
        }
        jdbc.update("INSERT INTO ai_reports(user_id, message, reason) VALUES (?,?,?)", userId, storable(message), storable(reason));
        events.publishEvent(new FailureAlerts.Notice("Respuesta de la IA denunciada en LoopDeck",
            "Alguien ha denunciado una respuesta de la IA. Está en la tabla ai_reports:\n\n"
                + "SELECT * FROM ai_reports ORDER BY created_at DESC;"));
    }

    public List<Report> of(String userId) {
        return jdbc.query("SELECT message, reason, created_at FROM ai_reports WHERE user_id = ? ORDER BY id",
            (row, i) -> new Report(row.getString(1), row.getString(2), row.getTimestamp(3).toInstant()), userId);
    }

    @Scheduled(cron = "0 1 4 * * *", zone = "Europe/Madrid")
    public void purgeOld() {
        jdbc.update("DELETE FROM ai_reports WHERE created_at < now() - make_interval(days => ?)", RETENTION_DAYS);
    }

    /** PostgreSQL no admite el carácter nulo en un texto. */
    private static String storable(String text) {
        return text == null || text.isBlank() ? null : text.replace("\0", "").strip();
    }
}
