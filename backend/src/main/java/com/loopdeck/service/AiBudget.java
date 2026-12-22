package com.loopdeck.service;

import com.loopdeck.exception.TooManyRequestsException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Date;
import java.time.LocalDate;
import java.time.ZoneId;

/**
 * Presupuesto diario de IA: uno para toda la aplicación y otro por cuenta, guardados en la base de datos para que
 * no se reinicien con el servidor. Las cuentas son gratuitas y sin verificar, así que el tope por cuenta no basta.
 *
 * <p>Se gasta antes de llamar a Gemini y en unidades según la respuesta máxima que admite cada petición (una por
 * cada 4096 tokens), que es lo que marca el coste: una definición 1, el tutor 2 y la generación de una lista 8. Con
 * las 2000 unidades por defecto, el peor día posible son unos 8 millones de tokens de salida; lo normal es que una
 * respuesta use una pequeña parte de su máximo.
 */
@Service
public class AiBudget {
    public static final int DEFINITION = 1;
    public static final int CHAT = 2;
    public static final int MASS_DEFINITIONS = 8;
    static final int RETENTION_DAYS = 30;
    private static final ZoneId ZONE = ZoneId.of("Europe/Madrid");

    private final JdbcTemplate jdbc;
    private final ApplicationEventPublisher events;
    private final int daily;
    private final int dailyPerUser;

    public AiBudget(JdbcTemplate jdbc, ApplicationEventPublisher events,
                    @Value("${ai.daily-budget:2000}") int daily,
                    @Value("${ai.daily-budget-per-user:500}") int dailyPerUser) {
        this.jdbc = jdbc;
        this.events = events;
        this.daily = daily;
        this.dailyPerUser = dailyPerUser;
    }

    /** Gasta {@code units} o lanza 429 sin gastar nada si no caben en alguno de los dos presupuestos de hoy. */
    @Transactional
    public void spend(String userId, int units) {
        Date today = Date.valueOf(LocalDate.now(ZONE));
        // La condición va en la propia escritura: dos peticiones a la vez no pueden pasarse del tope.
        boolean userHasRoom = units <= dailyPerUser && jdbc.update(
            "INSERT INTO ai_user_usage_daily(user_id, day, units) VALUES (?,?,?) ON CONFLICT (user_id, day) "
                + "DO UPDATE SET units = ai_user_usage_daily.units + EXCLUDED.units "
                + "WHERE ai_user_usage_daily.units + EXCLUDED.units <= ?", userId, today, units, dailyPerUser) == 1;
        if (!userHasRoom) {
            throw new TooManyRequestsException("Has usado toda la IA de hoy. Mañana podrás seguir");
        }
        boolean appHasRoom = units <= daily && jdbc.update(
            "INSERT INTO ai_usage_daily(day, units) VALUES (?,?) ON CONFLICT (day) "
                + "DO UPDATE SET units = ai_usage_daily.units + EXCLUDED.units "
                + "WHERE ai_usage_daily.units + EXCLUDED.units <= ?", today, units, daily) == 1;
        if (!appHasRoom) {
            events.publishEvent(new FailureAlerts.Failure("presupuesto diario de IA agotado", true));
            throw new TooManyRequestsException("La IA ha llegado a su límite de hoy. Mañana volverá a estar disponible");
        }
    }

    /** Devuelve lo gastado en una petición que Gemini no llegó a atender. */
    @Transactional
    public void refund(String userId, int units) {
        Date today = Date.valueOf(LocalDate.now(ZONE));
        jdbc.update("UPDATE ai_user_usage_daily SET units = GREATEST(units - ?, 0) WHERE user_id = ? AND day = ?", units, userId, today);
        jdbc.update("UPDATE ai_usage_daily SET units = GREATEST(units - ?, 0) WHERE day = ?", units, today);
    }

    @Scheduled(cron = "0 1 4 * * *", zone = "Europe/Madrid")
    @Transactional
    public void purgeOld() {
        jdbc.update("DELETE FROM ai_usage_daily WHERE day < CURRENT_DATE - ?", RETENTION_DAYS);
        jdbc.update("DELETE FROM ai_user_usage_daily WHERE day < CURRENT_DATE - ?", RETENTION_DAYS);
    }
}
