package com.loopdeck.service;

import com.loopdeck.exception.InvalidInputException;
import com.loopdeck.exception.RejectedInputException;
import com.loopdeck.model.Deck;
import com.loopdeck.repository.CardRepository;
import com.loopdeck.repository.DeckRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import jakarta.validation.constraints.NotBlank;

@Service
@RequiredArgsConstructor
public class DeckService {

    private final DeckRepository deckRepository;
    private final CardRepository cardRepository;
    private final com.loopdeck.mapper.DeckMapper deckMapper;
    private final StudyCalendars calendars;
    private final IdempotencyKeys idempotency;
    private final NewCardQuota quota;

    public record CreateDeckRequest(@NotBlank String name, String description, String parentId) {}
    public record UpdateDeckRequest(@NotBlank String name, String description) {}

    public void verifyOwnership(String userId, String deckId) {
        deckRepository.findByIdAndUserId(deckId, userId).orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe"));
    }

    /** Ver {@link DeckRepository#lockAccountContent}. */
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public void lockAccountContent(String userId) {
        deckRepository.lockAccountContent(userId);
    }

    @Transactional(readOnly = true)
    public List<Deck> getDecks(String userId) {
        return deckRepository.findByUserIdOrderByNameAsc(userId);
    }

    @Transactional
    public Deck createDeck(String userId, CreateDeckRequest req) {
        return createDeck(userId, req, null);
    }

    /** Con {@code requestKey}, repetir la misma petición devuelve el mazo ya creado en vez de otro igual. */
    @Transactional
    public Deck createDeck(String userId, CreateDeckRequest req, String requestKey) {
        deckRepository.lockAccountContent(userId);
        if (requestKey != null) {
            var created = idempotency.claim(userId, requestKey, "deck", req.name(), req.description(), req.parentId());
            if (created.isPresent()) {
                return deckRepository.findByIdAndUserId(created.get(), userId).orElseThrow(IdempotencyKeys::alreadyDeleted);
            }
        }
        UsageLimits.checkDescription(req.description(), null);
        if (req.parentId() != null && !req.parentId().isBlank()) verifyOwnership(userId, req.parentId());
        Deck deck = deckMapper.toEntity(req);
        if (req.parentId() == null || req.parentId().isBlank()) deck.setParentId(null);
        deck.setUserId(userId);
        UsageLimits.checkDecks(deckRepository.countByUserId(userId));
        deck = deckRepository.save(deck);
        if (requestKey != null) idempotency.complete(userId, requestKey, deck.getId());
        return deck;
    }

    @Transactional
    public Deck updateDeck(String userId, String deckId, UpdateDeckRequest req) {
        Deck deck = deckRepository.findByIdAndUserId(deckId, userId)
                .orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe"));
        UsageLimits.checkDescription(req.description(), deck.getDescription());
        deckMapper.updateEntity(req, deck);
        return deckRepository.save(deck);
    }

    /** {@code limit} nulo: sin límite. No toca ninguna tarjeta ni ningún repaso. */
    @Transactional
    public Deck limitNewCards(String userId, String deckId, Integer limit) {
        if (limit != null && (limit < 1 || limit > 999)) throw new InvalidInputException("El límite de nuevas debe estar entre 1 y 999");
        Deck deck = deckRepository.findByIdAndUserId(deckId, userId)
                .orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe"));
        deck.setNewPerDay(limit);
        return deckRepository.save(deck);
    }

    @Transactional
    public void deleteDeck(String userId, String deckId) {
        Deck deck = deckRepository.findByIdAndUserId(deckId, userId)
                .orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe"));
        deckRepository.delete(deck);
    }

    public record DeckStats(String deckId, long newCount, long learningCount, long reviewCount, long totalCount, long noteCount) {
        /** {@code raw} es nulo si el mazo no tiene tarjetas; {@code newLeft}, si no tiene límite de nuevas. */
        static DeckStats of(String deckId, CardRepository.DeckStatsProjection raw, Long newLeft) {
            if (raw == null) return new DeckStats(deckId, 0, 0, 0, 0, 0);
            long fresh = count(raw.getNewCount());
            return new DeckStats(deckId, newLeft == null ? fresh : Math.min(fresh, newLeft), count(raw.getLearningCount()),
                count(raw.getReviewCount()), count(raw.getTotalCount()), count(raw.getNoteCount()));
        }
        private static long count(Long value) { return value == null ? 0 : value; }
        long pending() { return newCount + learningCount + reviewCount; }
    }

    @Transactional(readOnly = true)
    public java.util.Map<String, DeckStats> getDeckStats(String userId) {
        List<Deck> decks = getDecks(userId);
        if (decks.isEmpty()) return java.util.Collections.emptyMap();

        List<String> deckIds = decks.stream().map(Deck::getId).toList();
        java.time.Instant now = java.time.Instant.now();
        StudyCalendar calendar = calendars.of(userId);
        var newLeft = quota.left(decks, calendar, now);
        var raw = cardRepository.getStatsForDecks(deckIds, now, calendar.dayEnd(now)).stream()
            .collect(java.util.stream.Collectors.toMap(CardRepository.DeckStatsProjection::getDeckId, value -> value));

        java.util.Map<String, DeckStats> result = new java.util.HashMap<>();
        for (String id : deckIds) result.put(id, DeckStats.of(id, raw.get(id), newLeft.get(id)));
        return result;
    }
}
