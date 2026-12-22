package com.loopdeck.service;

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

    @Transactional
    public void deleteDeck(String userId, String deckId) {
        Deck deck = deckRepository.findByIdAndUserId(deckId, userId)
                .orElseThrow(() -> new RejectedInputException("Ese mazo ya no existe"));
        deckRepository.delete(deck);
    }

    public record DeckStats(String deckId, long newCount, long learningCount, long reviewCount, long totalCount, long noteCount) {}

    @Transactional(readOnly = true)
    public java.util.Map<String, DeckStats> getDeckStats(String userId) {
        List<Deck> decks = getDecks(userId);
        if (decks.isEmpty()) return java.util.Collections.emptyMap();

        List<String> deckIds = decks.stream().map(Deck::getId).toList();
        java.time.Instant now = java.time.Instant.now();
        List<CardRepository.DeckStatsProjection> statsList = cardRepository.getStatsForDecks(deckIds, now, calendars.of(userId).dayEnd(now));

        java.util.Map<String, DeckStats> result = new java.util.HashMap<>();
        for (Deck d : decks) {
            result.put(d.getId(), new DeckStats(d.getId(), 0, 0, 0, 0, 0));
        }

        for (CardRepository.DeckStatsProjection s : statsList) {
            result.put(s.getDeckId(), new DeckStats(s.getDeckId(), 
                s.getNewCount() != null ? s.getNewCount() : 0L, 
                s.getLearningCount() != null ? s.getLearningCount() : 0L, 
                s.getReviewCount() != null ? s.getReviewCount() : 0L,
                s.getTotalCount() != null ? s.getTotalCount() : 0L,
                s.getNoteCount() != null ? s.getNoteCount() : 0L));
        }

        return result;
    }
}
