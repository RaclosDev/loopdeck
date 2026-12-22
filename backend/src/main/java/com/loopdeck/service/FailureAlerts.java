package com.loopdeck.service;

import com.loopdeck.service.mail.EmailSender;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;

/**
 * Aviso por correo cuando se acumulan fallos del servidor (respuestas 5xx, también las de la IA). Va a la dirección
 * de {@code ALERT_EMAIL}; sin ella no hace nada. Avisa con {@value #THRESHOLD} fallos en {@value #WINDOW_MINUTES}
 * minutos, o con uno solo si es urgente, y como mucho una vez por hora. El correo solo lleva la ruta genérica y el
 * recuento: el detalle está en el registro del servidor.
 */
@Component
public class FailureAlerts {
    private static final Logger log = LoggerFactory.getLogger(FailureAlerts.class);
    static final int THRESHOLD = 5;
    static final int WINDOW_MINUTES = 10;
    private static final Duration WINDOW = Duration.ofMinutes(WINDOW_MINUTES);
    private static final Duration PAUSE = Duration.ofHours(1);
    private static final int MAX_TRACKED = 1_000;

    /** Algo ha fallado en {@code source} (una ruta genérica o una descripción fija, nunca datos de nadie). */
    public record Failure(String source, boolean urgent) {}
    /** Algo que el dueño debe saber y no es un fallo. {@code subject} es fijo o casi: se avisa una vez por hora de cada uno. */
    public record Notice(String subject, String text) {}
    private record Seen(Instant at, String source) {}

    private final EmailSender email;
    private final String recipient;
    private final Clock clock;
    private final Deque<Seen> recent = new ArrayDeque<>();
    private Instant lastSent = Instant.MIN;
    private final Map<String, Instant> lastNotices = new HashMap<>();

    @Autowired
    public FailureAlerts(EmailSender email, @Value("${alert.email:}") String recipient) {
        this(email, recipient, Clock.systemUTC());
    }

    FailureAlerts(EmailSender email, String recipient, Clock clock) {
        this.email = email;
        this.recipient = recipient == null ? "" : recipient.trim();
        this.clock = clock;
    }

    @EventListener
    public void onFailure(Failure failure) {
        if (recipient.isEmpty()) return;
        Map<String, Long> summary;
        synchronized (this) {
            Instant now = clock.instant();
            recent.addLast(new Seen(now, failure.source()));
            while (recent.size() > MAX_TRACKED || recent.peekFirst().at().isBefore(now.minus(WINDOW))) recent.removeFirst();
            if (!failure.urgent() && recent.size() < THRESHOLD) return;
            if (lastSent.isAfter(now.minus(PAUSE))) return;
            lastSent = now;
            summary = recent.stream().collect(Collectors.groupingBy(Seen::source, TreeMap::new, Collectors.counting()));
            recent.clear();
        }
        send(message(summary));
    }

    /** Tiene su propia pausa: un aviso de estos no puede retrasar el de una caída. */
    @EventListener
    public void onNotice(Notice notice) {
        if (recipient.isEmpty()) return;
        synchronized (this) {
            Instant now = clock.instant();
            lastNotices.values().removeIf(sent -> !sent.isAfter(now.minus(PAUSE)));
            if (lastNotices.putIfAbsent(notice.subject(), now) != null) return;
        }
        send(email(notice.subject(), notice.text() + "\n\nSi se repite, no habrá otro aviso igual hasta dentro de una hora."));
    }

    private void send(EmailSender.Email message) {
        try {
            email.send(message);
        } catch (RuntimeException e) {
            log.warn("No se pudo mandar el aviso: {}", e.getClass().getSimpleName());
        }
    }

    private EmailSender.Email message(Map<String, Long> summary) {
        String lines = summary.entrySet().stream().map(entry -> "- " + entry.getKey() + ": " + entry.getValue())
                .collect(Collectors.joining("\n"));
        String text = "Fallos en los últimos " + WINDOW_MINUTES + " minutos:\n\n" + lines
                + "\n\nEl detalle está en el registro del servidor. No habrá otro aviso hasta dentro de una hora.";
        return email("LoopDeck está fallando", text);
    }

    private EmailSender.Email email(String subject, String text) {
        return new EmailSender.Email(recipient, subject, text,
                "<pre style=\"font-family:inherit;white-space:pre-wrap\">" + HtmlUtils.htmlEscape(text) + "</pre>");
    }
}
