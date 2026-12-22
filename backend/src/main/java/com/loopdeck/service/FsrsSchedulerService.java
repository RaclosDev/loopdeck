package com.loopdeck.service;

import com.loopdeck.model.Card;
import com.loopdeck.model.Review;
import com.loopdeck.repository.ReviewRepository;
import io.github.openspacedrepetition.Rating;
import io.github.openspacedrepetition.Scheduler;
import io.github.openspacedrepetition.State;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Collection;
import java.util.HashMap;
import java.util.stream.Collectors;

/**
 * Adaptador entre las tarjetas y repasos guardados y el planificador FSRS (la librería usa los parámetros de
 * FSRS-6). El estado de memoria se guarda en cada tarjeta, así que la planificación es determinista y sobrevive
 * a los reinicios.
 *
 * <p>Una tarjeta en repaso se cuenta en días de estudio ({@link StudyDay}): los días transcurridos que recibe
 * FSRS son cambios de día, no periodos de 24 horas, y el siguiente repaso cae N días de estudio después. Los
 * pasos de aprendizaje y reaprendizaje siguen contándose en minutos.
 */
@Service
public class FsrsSchedulerService {
    /** Marca de versión de lo ya guardado: se conserva aunque el algoritmo sea FSRS-6, porque cambiarla lo dejaría ilegible. */
    private static final String FSRS_STATE_PREFIX = "FSRS-5:";
    /**
     * Pesos por defecto actuales de FSRS-6, los de py-fsrs 6.3 y fsrs-rs. La librería trae los de la primera versión,
     * que daban 16 días a una tarjeta nueva marcada «Fácil» en vez de 8. El estado guardado (estabilidad en días y
     * dificultad) no depende de ellos: las tarjetas que ya existen siguen desde donde estaban.
     */
    private static final double[] FSRS_6_PARAMETERS = {
        0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796,
        1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542};
    private static final int MINUTES_PER_DAY = 1440;
    private static final double LEGACY_DIFFICULTY = 5.0;
    private static final int MAXIMUM_INTERVAL_DAYS = 36500;

    private final ReviewRepository reviews;

    public FsrsSchedulerService(ReviewRepository reviews) {
        this.reviews = reviews;
    }

    /**
     * El fuzz de la librería se desactiva: su cálculo del rango está mal (usa
     * {@code min(intervalo, fin - inicio)} en lugar de {@code min(intervalo, fin) - inicio}) y redondea
     * hacia arriba. El fuzz correcto se aplica en {@link #fuzzed}.
     */
    private Scheduler schedulerFor() {
        return Scheduler.builder()
                .parameters(FSRS_6_PARAMETERS)
                .desiredRetention(0.90)
                .learningSteps(new Duration[]{Duration.ofMinutes(1), Duration.ofMinutes(10)})
                .relearningSteps(new Duration[]{Duration.ofMinutes(10)})
                .maximumInterval(MAXIMUM_INTERVAL_DAYS)
                .enableFuzzing(false)
                .build();
    }

    private static long fuzzSeed(Card card) {
        String seedMaterial = (card.getId() == null ? "new-card" : card.getId()) + ":"
                + (card.getRepetitions() == null ? 0 : card.getRepetitions());
        int seed = seedMaterial.hashCode() & 0x7fffffff;
        return seed == 0 ? 1 : seed;
    }

    /** Rango {mínimo, máximo} en días del fuzz de FSRS para un intervalo de {@code interval} días. */
    static int[] fuzzRange(int interval, int maximumInterval) {
        double[][] ranges = {{2.5, 7.0, 0.15}, {7.0, 20.0, 0.1}, {20.0, Double.POSITIVE_INFINITY, 0.05}};
        double delta = 1.0;
        for (double[] range : ranges) {
            delta += range[2] * Math.max(Math.min(interval, range[1]) - range[0], 0.0);
        }
        int min = Math.max(2, (int) Math.round(interval - delta));
        int max = Math.min((int) Math.round(interval + delta), maximumInterval);
        return new int[]{Math.min(min, max), max};
    }

    /** Intervalo con fuzz (en días) para {@code interval} >= 3; {@code random} es un valor en [0, 1). */
    static int fuzzedDays(int interval, double random, int maximumInterval) {
        if (interval < 3) return interval;
        int[] range = fuzzRange(interval, maximumInterval);
        return Math.min((int) Math.floor(random * (range[1] - range[0] + 1) + range[0]), maximumInterval);
    }

    /**
     * Un repaso según la librería, que cuenta los días transcurridos como periodos completos de 24 horas. En una
     * tarjeta en repaso se le pasa el último repaso colocado a tantas veces 24 horas como días de estudio han
     * pasado: lo de anoche cuenta como un día y no como el mismo día.
     */
    private io.github.openspacedrepetition.Card answer(Scheduler scheduler, io.github.openspacedrepetition.Card current,
            int rating, Instant at, StudyCalendar calendar) {
        if (current.getState() == State.REVIEW && current.getLastReview() != null) {
            current = new io.github.openspacedrepetition.Card(current);
            current.setLastReview(at.minus(Duration.ofDays(calendar.daysBetween(current.getLastReview(), at))));
        }
        return scheduler.reviewCard(current, rating(rating), at).card();
    }

    /**
     * Revisa la tarjeta y aplica el fuzz al intervalo cuando la tarjeta queda en repaso. Se usa tanto en la
     * previsualización como al guardar, con la misma semilla, para que ambas coincidan.
     */
    private io.github.openspacedrepetition.Card reviewWithFuzz(Card card, Scheduler scheduler,
            io.github.openspacedrepetition.Card current, int rating, Instant now, StudyCalendar calendar) {
        io.github.openspacedrepetition.Card next = answer(scheduler, current, rating, now, calendar);
        if (next.getState() == State.REVIEW) {
            int days = (int) Duration.between(now, next.getDue()).toDays();
            if (days >= 3) {
                double random = new java.util.Random(fuzzSeed(card)).nextDouble();
                days = fuzzedDays(days, random, MAXIMUM_INTERVAL_DAYS);
            }
            next.setDue(calendar.plusDays(now, days));
        }
        return next;
    }

    private io.github.openspacedrepetition.Card stateFor(Card card, Scheduler scheduler, List<Review> loadedHistory, StudyCalendar calendar) {
        if (card.getFsrsState() != null && !card.getFsrsState().isBlank()) {
            if (!card.getFsrsState().startsWith(FSRS_STATE_PREFIX)) {
                throw new IllegalStateException("Unsupported FSRS card-state version for card " + card.getId());
            }
            return io.github.openspacedrepetition.Card.fromJson(card.getFsrsState().substring(FSRS_STATE_PREFIX.length()));
        }

        List<Review> history = loadedHistory.stream()
                .filter(review -> !review.isUndone())
                .sorted(Comparator.comparing(Review::getReviewedAt))
                .toList();

        io.github.openspacedrepetition.Card fsrs = io.github.openspacedrepetition.Card.builder()
                .cardId(stableCardId(card.getId()))
                .due(card.getDue() == null ? Instant.now() : card.getDue())
                .build();

        if (!history.isEmpty()) {
            for (Review review : history) {
                fsrs = answer(scheduler, fsrs, review.getRating(), review.getReviewedAt(), calendar);
            }
            return fsrs;
        }

        // Las tarjetas antiguas pueden no tener historial de repasos. Se reconstruye la memoria desde su
        // intervalo actual (con 90 % de retención, la estabilidad equivale al intervalo) en lugar de simular
        // dos repasos buenos, que convertían un intervalo de 3 días en unos 60.
        if ("review".equals(card.getState()) || "relearning".equals(card.getState())) {
            double interval = card.getIntervalDays() == null ? 0.0 : Math.max(0.0, card.getIntervalDays());
            double stability = Math.max(1.0, interval);
            Instant due = card.getDue() == null ? Instant.now() : card.getDue();
            fsrs.setState(State.REVIEW);
            fsrs.setStep(null);
            fsrs.setStability(stability);
            fsrs.setDifficulty(LEGACY_DIFFICULTY);
            fsrs.setLastReview(due.minus(Duration.ofMillis((long) (stability * 86_400_000L))));
            if ("relearning".equals(card.getState())) {
                fsrs.setState(State.RELEARNING);
                fsrs.setStep(0);
            }
        } else if ("learning".equals(card.getState())) {
            fsrs.setStep(Math.max(0, card.getLearningStep() == null ? 0 : card.getLearningStep()));
        }
        return fsrs;
    }

    /** Los plazos que anuncia cada botón si se responde en {@code now}. */
    Map<Integer, String> preview(Card card, Instant now, StudyCalendar calendar) {
        return previewAll(List.of(card), now, calendar).get(card.getId());
    }

    Map<String, Map<Integer, String>> previewAll(Collection<Card> cards, Instant now, StudyCalendar calendar) {
        List<Card> legacyCards = cards.stream()
                .filter(card -> card.getFsrsState() == null || card.getFsrsState().isBlank())
                .toList();
        Map<String, List<Review>> historyByCard = new HashMap<>();
        if (!legacyCards.isEmpty()) {
            List<String> ids = legacyCards.stream().map(Card::getId).toList();
            historyByCard = reviews.findByCardIdInAndUndoneFalseOrderByReviewedAtAsc(ids).stream()
                    .collect(Collectors.groupingBy(Review::getCardId));
        }

        Map<String, Map<Integer, String>> result = new HashMap<>();
        for (Card card : cards) {
            Map<Integer, String> options = new HashMap<>();
            List<Review> history = historyByCard.getOrDefault(card.getId(), List.of());
            for (int value = 1; value <= 4; value++) {
                // A fresh scheduler per option makes preview fuzzing identical to the subsequent
                // persisted answer, regardless of which other buttons were calculated first.
                Scheduler scheduler = schedulerFor();
                io.github.openspacedrepetition.Card current = stateFor(card, scheduler, history, calendar);
                io.github.openspacedrepetition.Card next = reviewWithFuzz(card, scheduler, current, value, now, calendar);
                options.put(value, next.getState() == State.REVIEW
                        ? calendar.daysBetween(now, next.getDue()) + "d"
                        : format(Duration.between(now, next.getDue())));
            }
            result.put(card.getId(), Map.copyOf(options));
        }
        return Map.copyOf(result);
    }

    /** Aplica la respuesta dada en {@code now}, que puede ser anterior a este momento (repasos hechos sin conexión). */
    void apply(Card card, int rating, Integer customIntervalMinutes, Instant now, StudyCalendar calendar) {
        Scheduler scheduler = schedulerFor();
        List<Review> history = card.getFsrsState() == null || card.getFsrsState().isBlank()
                ? reviews.findByCardIdOrderByReviewedAtDesc(card.getId()) : List.of();
        io.github.openspacedrepetition.Card current = stateFor(card, scheduler, history, calendar);
        io.github.openspacedrepetition.Card next = reviewWithFuzz(card, scheduler, current, rating, now, calendar);

        // Intervalo a mano: el repaso cuenta como uno normal (estabilidad, dificultad, último repaso e
        // historial se actualizan con la calificación recibida) y solo la fecha pasa a ser la elegida, como
        // «Set due date» de Anki. Si se aplaza un día o más, la tarjeta sale de los pasos de aprendizaje:
        // si no, al volver seguiría en pasos de minutos aunque hayan pasado semanas.
        if (customIntervalMinutes != null) {
            next.setDue(customIntervalMinutes % MINUTES_PER_DAY == 0
                    ? calendar.plusDays(now, customIntervalMinutes / MINUTES_PER_DAY)
                    : now.plus(Duration.ofMinutes(customIntervalMinutes)));
            if (customIntervalMinutes >= MINUTES_PER_DAY && next.getState() != State.REVIEW) {
                next.setState(State.REVIEW);
                next.setStep(null);
            }
        }

        card.setFsrsState(FSRS_STATE_PREFIX + next.toJson());
        card.setDue(next.getDue());
        card.setState(next.getState().name().toLowerCase());
        card.setLearningStep(next.getStep() == null ? 0 : next.getStep());
        // Por debajo de un día, la cola respeta la hora exacta; a partir de uno, cuenta por día de estudio.
        double intervalDays;
        if (customIntervalMinutes != null) intervalDays = customIntervalMinutes / (double) MINUTES_PER_DAY;
        else if (next.getState() == State.REVIEW) intervalDays = calendar.daysBetween(now, next.getDue());
        else intervalDays = Math.max(0, Duration.between(now, next.getDue()).toMillis() / 86_400_000.0);
        card.setIntervalDays(intervalDays);
        card.setRepetitions((card.getRepetitions() == null ? 0 : card.getRepetitions()) + 1);
        if (rating == 1 && "review".equals(current.getState().name().toLowerCase())) {
            card.setLapses((card.getLapses() == null ? 0 : card.getLapses()) + 1);
            if (card.getLapses() >= 8) card.setLeech(true);
        }
        if (next.getDifficulty() != null) {
            // Keep the legacy field populated for older clients; FSRS uses its own state JSON.
            card.setEaseFactor(next.getDifficulty());
        }
    }

    private static Rating rating(int value) {
        return switch (value) {
            case 1 -> Rating.AGAIN;
            case 2 -> Rating.HARD;
            case 3 -> Rating.GOOD;
            case 4 -> Rating.EASY;
            default -> throw new IllegalArgumentException("Rating must be between 1 and 4");
        };
    }

    private static int stableCardId(String id) {
        int value = id == null ? 1 : (id.hashCode() & 0x7fffffff);
        return value == 0 ? 1 : value;
    }

    private static String format(Duration duration) {
        long minutes = Math.max(1, Math.round(duration.toMillis() / 60_000.0));
        if (minutes < 60) return minutes + "m";
        if (minutes < 1440) return Math.round(minutes / 60.0) + "h";
        return Math.max(1, Math.round(minutes / 1440.0)) + "d";
    }
}
