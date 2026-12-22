package com.loopdeck.service;

import com.loopdeck.service.FailureAlerts.Failure;
import com.loopdeck.service.mail.EmailSender;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FailureAlertsTest {
    private final List<EmailSender.Email> sent = new ArrayList<>();
    private Instant now = Instant.parse("2026-12-21T10:00:00Z");
    private final Clock clock = new Clock() {
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    };
    private final EmailSender sender = new EmailSender() {
        @Override public boolean enabled() { return true; }
        @Override public void send(Email email) { sent.add(email); }
    };

    private void fail(FailureAlerts alerts, int times) {
        for (int i = 0; i < times; i++) alerts.onFailure(new Failure("GET /api/ai/definition 503", false));
    }

    @Test
    void severalFailuresInAFewMinutesSendOneEmailWithTheRoutesAndTheCount() {
        FailureAlerts alerts = new FailureAlerts(sender, " aviso@example.invalid ", clock);
        fail(alerts, FailureAlerts.THRESHOLD - 1);
        assertTrue(sent.isEmpty());
        alerts.onFailure(new Failure("POST /api/notes 500", false));

        assertEquals(1, sent.size());
        assertEquals("aviso@example.invalid", sent.get(0).to());
        assertTrue(sent.get(0).text().contains("- GET /api/ai/definition 503: 4\n- POST /api/notes 500: 1"));
    }

    @Test
    void thereIsAtMostOneEmailPerHourEvenIfItKeepsFailing() {
        FailureAlerts alerts = new FailureAlerts(sender, "aviso@example.invalid", clock);
        for (int minute = 0; minute < 60; minute++) {
            fail(alerts, 10);
            alerts.onFailure(new Failure("presupuesto diario de IA agotado", true));
            now = now.plus(Duration.ofMinutes(1));
        }
        assertEquals(1, sent.size());
        fail(alerts, 1);
        assertEquals(2, sent.size());
    }

    @Test
    void isolatedFailuresDoNotAlertAndAnUrgentOneDoes() {
        FailureAlerts alerts = new FailureAlerts(sender, "aviso@example.invalid", clock);
        for (int i = 0; i < 50; i++) { fail(alerts, 1); now = now.plus(Duration.ofMinutes(5)); }
        assertTrue(sent.isEmpty());
        alerts.onFailure(new Failure("presupuesto diario de IA agotado", true));
        assertEquals(1, sent.size());
    }

    @Test
    void withoutAnAddressNothingIsSentAndABrokenSenderNeverBreaksTheRequest() {
        for (String none : new String[] {null, "", "  "}) fail(new FailureAlerts(sender, none, clock), 100);
        assertTrue(sent.isEmpty());

        EmailSender broken = new EmailSender() {
            @Override public boolean enabled() { return true; }
            @Override public void send(Email email) { throw new IllegalStateException("sin red"); }
        };
        assertDoesNotThrow(() -> fail(new FailureAlerts(broken, "aviso@example.invalid", clock), 10));
    }

    @Test
    void aNoticeIsSentOncePerHourAndNeverDelaysTheAlertOfAnOutage() {
        FailureAlerts alerts = new FailureAlerts(sender, "aviso@example.invalid", clock);
        for (int i = 0; i < 5; i++) alerts.onNotice(new FailureAlerts.Notice("Denuncia", "Texto fijo"));
        alerts.onNotice(new FailureAlerts.Notice("Otro", "Texto fijo"));
        fail(alerts, FailureAlerts.THRESHOLD);
        assertEquals(java.util.List.of("Denuncia", "Otro", "LoopDeck está fallando"), sent.stream().map(EmailSender.Email::subject).toList());
        now = now.plus(Duration.ofHours(1));
        alerts.onNotice(new FailureAlerts.Notice("Denuncia", "Texto fijo"));
        assertEquals(4, sent.size());
    }
}
