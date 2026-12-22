package com.loopdeck.service;

import com.loopdeck.TestcontainersConfiguration;
import com.loopdeck.exception.TooManyRequestsException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Lo que se cuenta por días en la base de datos: el gasto de IA y las métricas de carga. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class DailyUsageIntegrationTest {
    @Autowired JdbcTemplate jdbc;
    @Autowired TransactionTemplate transactions;
    final List<Object> events = Collections.synchronizedList(new ArrayList<>());
    String user, other;

    @BeforeEach void seed() {
        user = UUID.randomUUID().toString();
        other = UUID.randomUUID().toString();
        for (String id : List.of(user, other)) jdbc.update("INSERT INTO users(id,email,name) VALUES (?,?,?)", id, id + "@example.invalid", "Uso");
        jdbc.update("DELETE FROM ai_usage_daily");
        jdbc.update("DELETE FROM web_vitals_daily");
    }
    @AfterEach void clean() { jdbc.update("DELETE FROM users WHERE id IN (?,?)", user, other); }

    /** Cada llamada crea otro servicio: nada de lo gastado puede depender de la memoria del proceso. */
    private void spend(String id, int units, int daily, int perUser) {
        AiBudget budget = new AiBudget(jdbc, events::add, daily, perUser);
        transactions.executeWithoutResult(status -> budget.spend(id, units));
    }
    private int spentToday() { return jdbc.queryForObject("SELECT COALESCE(SUM(units),0) FROM ai_usage_daily", Integer.class); }

    @Test void theAiBudgetPerAccountSurvivesARestartAndDoesNotAffectTheRest() {
        for (int i = 0; i < 5; i++) spend(user, 2, 1000, 11);
        assertThrows(TooManyRequestsException.class, () -> spend(user, 2, 1000, 11));
        spend(user, 1, 1000, 11);
        spend(other, 8, 1000, 11);
        assertEquals(19, spentToday());
        assertTrue(events.isEmpty());
    }

    @Test void aRefundReturnsTheUnitsToTheAccountAndToTheApplication() {
        AiBudget budget = new AiBudget(jdbc, events::add, 10, 10);
        transactions.executeWithoutResult(status -> { budget.spend(user, 8); budget.refund(user, 8); });
        assertEquals(0, spentToday());
        spend(user, 8, 10, 10);
        transactions.executeWithoutResult(status -> budget.refund(user, 100));
        assertEquals(0, spentToday());
    }

    @Test void theGlobalAiBudgetStopsEveryoneAlertsAndChargesNothingForWhatItRejects() {
        spend(user, 8, 10, 500);
        assertThrows(TooManyRequestsException.class, () -> spend(other, 8, 10, 500));
        assertEquals(8, spentToday());
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM ai_user_usage_daily WHERE user_id = ?", Integer.class, other));
        assertEquals(1, events.size());
        assertTrue(((FailureAlerts.Failure) events.get(0)).urgent());
        assertThrows(TooManyRequestsException.class, () -> spend(other, 1, 0, 500));
    }

    @Test void simultaneousRequestsNeverPassTheAiBudget() throws Exception {
        var pool = Executors.newFixedThreadPool(8);
        try {
            Callable<Boolean> attempt = () -> {
                try { spend(user, 1, 20, 500); return true; } catch (TooManyRequestsException full) { return false; }
            };
            int accepted = 0;
            for (var result : pool.invokeAll(Collections.nCopies(60, attempt))) if (result.get()) accepted++;
            assertEquals(20, accepted);
            assertEquals(20, spentToday());
        } finally { pool.shutdownNow(); }
    }

    @Test void measuresAreWrittenTogetherAccumulateAndGiveThePercentileSeventyFive() {
        VitalMetrics metrics = new VitalMetrics(jdbc, transactions);
        for (int ms : new int[] {1000, 1200, 1400, 1600, 1834, 2500, 3100, 9999}) metrics.record("LCP", ms, "/hub/:id", "mobile");
        metrics.record("CLS", 0.104, "/", "desktop");
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM web_vitals_daily", Integer.class));

        metrics.flush();
        metrics.flush();
        assertEquals(9, jdbc.queryForObject("SELECT SUM(samples) FROM web_vitals_daily", Integer.class));
        metrics.record("LCP", 1000, "/hub/:id", "mobile");
        metrics.flush();

        // 9 medidas: el 75 % está en la séptima.
        var lcp = jdbc.queryForMap("SELECT * FROM web_vitals_p75 WHERE metric = 'LCP'");
        assertEquals(0, new BigDecimal("2500").compareTo((BigDecimal) lcp.get("p75")));
        assertEquals(0, new BigDecimal("9").compareTo((BigDecimal) lcp.get("samples")));
        assertEquals(0, new BigDecimal("0.1").compareTo(jdbc.queryForObject("SELECT p75 FROM web_vitals_p75 WHERE metric = 'CLS'", BigDecimal.class)));
    }

    @Test void bucketsKeepTwoSignificantDigits() {
        assertEquals(1800, VitalMetrics.bucket("LCP", 1834.5));
        assertEquals(75, VitalMetrics.bucket("INP", 75.2));
        assertEquals(100, VitalMetrics.bucket("INP", 104));
        assertEquals(600_000, VitalMetrics.bucket("TTFB", 600_000));
        assertEquals(0, VitalMetrics.bucket("CLS", 0));
        assertEquals(100, VitalMetrics.bucket("CLS", 0.104));
    }

    @Test void aFailedWriteKeepsTheMeasuresForTheNextOne() {
        VitalMetrics metrics = new VitalMetrics(jdbc, transactions);
        metrics.record("LCP", 1000, "/", "mobile");
        jdbc.execute("ALTER TABLE web_vitals_daily RENAME TO web_vitals_daily_off");
        try { metrics.flush(); } finally { jdbc.execute("ALTER TABLE web_vitals_daily_off RENAME TO web_vitals_daily"); }
        metrics.flush();
        assertEquals(1, jdbc.queryForObject("SELECT SUM(samples) FROM web_vitals_daily", Integer.class));
    }

    @Test void aReportedAnswerIsKeptWithItsAccountAndTheOwnerIsToldWithoutTheContent() {
        AiReports reports = new AiReports(jdbc, events::add);
        reports.report(user, " Respuesta\0 dañina ", " ");
        reports.report(other, "Otra", "Motivo");
        assertEquals("Respuesta dañina", reports.of(user).get(0).message());
        assertEquals(1, reports.of(user).size());
        assertEquals("Motivo", reports.of(other).get(0).reason());
        assertTrue(events.stream().noneMatch(event -> event.toString().contains("dañina")));
        assertEquals(2, events.size());

        for (int i = 1; i < AiReports.REPORTS_PER_HOUR; i++) reports.report(user, "x", null);
        assertThrows(TooManyRequestsException.class, () -> reports.report(user, "x", null));

        jdbc.update("UPDATE ai_reports SET created_at = now() - interval '181 days' WHERE user_id = ?", other);
        reports.purgeOld();
        assertEquals(0, reports.of(other).size());
        jdbc.update("DELETE FROM users WHERE id = ?", user);
        assertEquals(0, reports.of(user).size());
    }

    @Test void theOwnerIsToldOncePerWeekWhenTheDatabaseIsFillingUp() {
        jdbc.update("DELETE FROM owner_notices");
        new DatabaseSizeWatch(jdbc, events::add, 1_000_000).check();
        new DatabaseSizeWatch(jdbc, events::add, 0).check();
        assertTrue(events.isEmpty());
        // Cada llamada es otro arranque del servidor.
        for (int i = 0; i < 3; i++) new DatabaseSizeWatch(jdbc, events::add, 1).check();
        assertEquals(1, events.size());
        jdbc.update("UPDATE owner_notices SET sent_at = now() - interval '8 days'");
        new DatabaseSizeWatch(jdbc, events::add, 1).check();
        assertEquals(2, events.size());
    }

    @Test void oldRowsArePurged() {
        jdbc.update("INSERT INTO web_vitals_daily VALUES (CURRENT_DATE - 181,'LCP','/','mobile',1000,1),(CURRENT_DATE - 10,'LCP','/','mobile',1000,1)");
        jdbc.update("INSERT INTO ai_usage_daily VALUES (CURRENT_DATE - 31, 5),(CURRENT_DATE - 1, 5)");
        assertEquals(1, new VitalMetrics(jdbc, transactions).purgeOld());
        new AiBudget(jdbc, events::add, 1, 1).purgeOld();
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM ai_usage_daily", Integer.class));
    }
}
