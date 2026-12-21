package com.loopdeck.service;

import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.TransactionException;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Date;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * Medidas de velocidad agregadas por día, métrica, pantalla, dispositivo y cubo de valor ({@code web_vitals_daily}).
 * Se cuentan en memoria y se vuelcan como mucho una vez por hora, y al apagar: escribir en cada visita mantendría
 * despierta la base de datos (Neon). Si el proceso muere sin apagarse se pierde a lo sumo una hora de medidas.
 * El percentil 75 se consulta con la vista {@code web_vitals_p75}.
 */
@Service
public class VitalMetrics {
    private static final Logger log = LoggerFactory.getLogger(VitalMetrics.class);
    static final int RETENTION_DAYS = 180;
    /** Combinaciones distintas en memoria: muy por encima de lo que da una hora de visitas reales. */
    static final int MAX_PENDING = 5_000;

    record Key(LocalDate day, String metric, String route, String device, int bucket) {}

    private final Map<Key, Long> pending = new ConcurrentHashMap<>();
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transactions;

    public VitalMetrics(JdbcTemplate jdbc, TransactionTemplate transactions) {
        this.jdbc = jdbc;
        this.transactions = transactions;
    }

    public void record(String metric, double value, String route, String device) {
        Key key = new Key(LocalDate.now(ZoneOffset.UTC), metric, route, device, bucket(metric, value));
        if (pending.size() >= MAX_PENDING && !pending.containsKey(key)) return;
        pending.merge(key, 1L, Long::sum);
    }

    /** Valor redondeado hacia abajo a dos cifras; en CLS, que va de 0 a 1 y pico, en milésimas. */
    static int bucket(String metric, double value) {
        int rounded = (int) Math.round("CLS".equals(metric) ? value * 1000 : value);
        int step = 1;
        while (rounded / step >= 100) step *= 10;
        return rounded / step * step;
    }

    @Scheduled(initialDelay = 1, fixedDelay = 1, timeUnit = TimeUnit.HOURS)
    @PreDestroy
    public void flush() {
        Map<Key, Long> batch = new HashMap<>();
        for (Key key : pending.keySet()) {
            Long samples = pending.remove(key);
            if (samples != null) batch.put(key, samples);
        }
        if (batch.isEmpty()) return;
        try {
            transactions.executeWithoutResult(status -> jdbc.batchUpdate(
                "INSERT INTO web_vitals_daily(day, metric, route, device, bucket, samples) VALUES (?,?,?,?,?,?) "
                    + "ON CONFLICT (day, metric, route, device, bucket) DO UPDATE SET samples = web_vitals_daily.samples + EXCLUDED.samples",
                batch.entrySet(), 500, (statement, entry) -> {
                    Key key = entry.getKey();
                    statement.setDate(1, Date.valueOf(key.day()));
                    statement.setString(2, key.metric());
                    statement.setString(3, key.route());
                    statement.setString(4, key.device());
                    statement.setInt(5, key.bucket());
                    statement.setLong(6, entry.getValue());
                }));
        } catch (DataAccessException | TransactionException e) {
            batch.forEach((key, samples) -> pending.merge(key, samples, Long::sum));
            log.warn("No se pudieron guardar las métricas de carga; se reintentará: {}", e.getClass().getSimpleName());
        }
    }

    @Scheduled(cron = "0 1 4 * * *", zone = "Europe/Madrid")
    public int purgeOld() {
        return jdbc.update("DELETE FROM web_vitals_daily WHERE day < CURRENT_DATE - ?", RETENTION_DAYS);
    }
}
