package com.loopdeck.service;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import com.loopdeck.exception.ConflictException;
import com.loopdeck.exception.InvalidInputException;
import com.loopdeck.model.Card;
import com.loopdeck.model.Review;
import com.loopdeck.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class StudyReviewService {
    private final CardRepository cards;
    private final ReviewRepository reviews;
    private final FsrsSchedulerService scheduler;
    private final ObjectMapper json;
    private final jakarta.persistence.EntityManager entityManager;
    private final SiblingBurying burying;
    private final StudyCalendars calendars;

    /** Antigüedad máxima que se acepta para una respuesta dada sin conexión. */
    static final Duration MAX_REVIEW_AGE = Duration.ofDays(7);

    /** La tarjeta ya planificada y los plazos que anunciarán sus botones la próxima vez que salga. */
    public record ReviewResult(Card card, String reviewId, Map<Integer, String> intervals) {}
    public record RestoreResult(Card card, boolean alreadyUndone) {}

    @Transactional
    public ReviewResult review(String user, String cardId, int rating, int timeTakenMs, String requestId) {
        return review(user, cardId, rating, timeTakenMs, requestId, null);
    }

    @Transactional
    public ReviewResult review(String user, String cardId, int rating, int timeTakenMs, String requestId, Integer customIntervalMinutes) {
        return review(user, cardId, rating, timeTakenMs, requestId, customIntervalMinutes, null);
    }

    /**
     * {@code expectedReps} es el número de repasos que la tarjeta tenía para quien responde. Si ya no
     * coincide (la repasó otro dispositivo o pestaña) se responde 409 sin tocar nada, para no aplicar
     * dos veces el mismo turno de estudio. Sin él se comporta como antes.
     */
    @Transactional
    public ReviewResult review(String user, String cardId, int rating, int timeTakenMs, String requestId,
                               Integer customIntervalMinutes, Integer expectedReps) {
        return review(user, cardId, rating, timeTakenMs, requestId, customIntervalMinutes, expectedReps, null);
    }

    /**
     * {@code reviewedAt} es cuándo se respondió, si se envía más tarde (repasos sin conexión). Se acota: ni en el
     * futuro, ni hace más de {@link #MAX_REVIEW_AGE}, ni antes del último repaso de la tarjeta.
     */
    @Transactional
    public ReviewResult review(String user, String cardId, int rating, int timeTakenMs, String requestId,
                               Integer customIntervalMinutes, Integer expectedReps, Instant reviewedAt) {
        if (expectedReps != null && expectedReps < 0) throw new InvalidInputException("El número de repasos esperado no es válido");
        if (rating < 1 || rating > 4 || timeTakenMs < 0) throw new InvalidInputException("Calificación o tiempo no válido");
        if (customIntervalMinutes != null && (customIntervalMinutes < 1 || customIntervalMinutes > 5_256_000))
            throw new InvalidInputException("El intervalo personalizado no es válido");
        String id = requestId == null ? UUID.randomUUID().toString() : requestId;
        try { if (!UUID.fromString(id).toString().equalsIgnoreCase(id)) throw new IllegalArgumentException(); id = UUID.fromString(id).toString(); }
        catch (IllegalArgumentException ex) { throw new InvalidInputException("Identificador de acción no válido"); }
        StudyCalendar calendar = calendars.of(user);
        Card card = ownedLockedCard(user, cardId);
        var existing = reviews.findById(id);
        if (existing.isPresent()) {
            var review = existing.get();
            boolean sameCustomInterval = customIntervalMinutes == null || Math.abs(review.getIntervalDays() - customIntervalMinutes / 1440.0) < 0.000_001;
            if (!cardId.equals(review.getCardId()) || review.getRating() != rating || !Objects.equals(review.getTimeTakenMs(), timeTakenMs > 0 ? timeTakenMs : null) || !sameCustomInterval)
                throw new ConflictException("El identificador ya corresponde a otra acción");
            if (review.isUndone()) throw new ConflictException("Esta revisión ya se ha deshecho");
            return new ReviewResult(card, id, scheduler.preview(card, Instant.now(), calendar));
        }
        if (expectedReps != null && expectedReps != (card.getRepetitions() == null ? 0 : card.getRepetitions()))
            throw new ConflictException("La tarjeta ya se ha repasado en otro dispositivo; actualiza el estudio");
        if (card.getState() == null || !java.util.List.of("new", "learning", "review", "relearning").contains(card.getState()))
            throw new ConflictException("El estado de la tarjeta no es válido");
        Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
        Instant timestamp = answeredAt(reviewedAt, now);
        var latest = reviews.findFirstByCardIdOrderByReviewedAtDescIdDesc(cardId);
        if (latest.isPresent() && !timestamp.isAfter(latest.get().getReviewedAt())) timestamp = latest.get().getReviewedAt().plus(1, ChronoUnit.MICROS);
        // El historial siempre avanza, pero la planificación nunca parte del futuro aunque el reloj haya retrocedido.
        Instant effective = timestamp.isAfter(now) ? now : timestamp;
        String previous = encode(CardSchedule.capture(card));
        scheduler.apply(card, rating, customIntervalMinutes, effective, calendar);
        cards.save(card);
        // Las hermanas esperan al siguiente día de estudio. Deshacer no las desentierra: siguen donde estaban.
        burying.buryAfterReview(card.getNoteId(), card.getId(), effective, calendar);
        Review review = new Review(id, cardId, rating, card.getIntervalDays(), card.getEaseFactor(), timeTakenMs > 0 ? timeTakenMs : null, timestamp);
        review.setPreviousState(previous);
        // An assigned action ID must insert: merge could overwrite a concurrent action on another card.
        try {
            entityManager.persist(review);
            entityManager.flush();
        } catch (jakarta.persistence.EntityExistsException | org.hibernate.exception.ConstraintViolationException ex) {
            throw new ConflictException("El identificador ya corresponde a otra acción");
        }
        return new ReviewResult(card, id, scheduler.preview(card, Instant.now(), calendar));
    }

    private static Instant answeredAt(Instant reviewedAt, Instant now) {
        if (reviewedAt == null || reviewedAt.isAfter(now)) return now;
        Instant oldest = now.minus(MAX_REVIEW_AGE);
        return (reviewedAt.isBefore(oldest) ? oldest : reviewedAt).truncatedTo(ChronoUnit.MICROS);
    }

    @Transactional
    public RestoreResult restore(String user, String cardId, String reviewId, Card legacyState) {
        Card card = ownedLockedCard(user, cardId);
        Review target;
        if (reviewId != null) {
            try { reviewId = UUID.fromString(reviewId).toString(); }
            catch (IllegalArgumentException ex) { throw new InvalidInputException("Invalid review ID"); }
            target = reviews.findById(reviewId).filter(r -> cardId.equals(r.getCardId()))
                .orElseThrow(() -> new ConflictException("La revisión ya no está disponible"));
            if (target.isUndone()) return new RestoreResult(card, true);
        } else {
            target = latestActive(cardId);
            if (target.getPreviousState() == null || legacyState == null || !decode(target.getPreviousState()).equals(CardSchedule.capture(legacyState)))
                throw new ConflictException("Actualiza el estudio antes de deshacer");
            if (reviews.existsByCardIdAndUndoneTrueAndPreviousState(cardId, target.getPreviousState()))
                throw new ConflictException("Actualiza el estudio antes de deshacer");
        }
        if (!latestActive(cardId).getId().equals(target.getId()) || target.getPreviousState() == null)
            throw new ConflictException("La tarjeta ha cambiado; actualiza el estudio antes de deshacer");
        decode(target.getPreviousState()).restore(card);
        cards.save(card);
        target.setUndone(true);
        reviews.save(target);
        return new RestoreResult(card, false);
    }

    private Card ownedLockedCard(String user, String id) {
        return cards.lockNoteOfCard(id, user).flatMap(note -> cards.findLockedById(id))
            .orElseThrow(() -> new IllegalArgumentException("Tarjeta no encontrada"));
    }
    private Review latestActive(String cardId) {
        return reviews.findFirstByCardIdAndUndoneFalseOrderByReviewedAtDescIdDesc(cardId)
            .orElseThrow(() -> new ConflictException("No hay una revisión disponible para deshacer"));
    }
    private String encode(CardSchedule state) {
        try { return json.writeValueAsString(state); }
        catch (JacksonException ex) { throw new IllegalStateException("Unable to serialize review snapshot", ex); }
    }
    private CardSchedule decode(String state) {
        try { return json.readValue(state, CardSchedule.class); }
        catch (JacksonException ex) { throw new IllegalStateException("Unable to read review snapshot", ex); }
    }
}
