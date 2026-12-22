package com.loopdeck.service;

import com.loopdeck.exception.InvalidInputException;
import com.loopdeck.model.Card;
import com.loopdeck.repository.CardRepository;
import com.loopdeck.repository.DeckRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class StudyPreparationService {
    private final DeckRepository decks;
    private final CardRepository cards;
    private final CardService cardService;
    private final StudyCalendars calendars;
    private final PlatformTransactionManager transactions;
    public record PreparedStudy(CardService.StudyBatch batch, long validForMs) {}

    private record Queues(List<Card> cards, Map<String, CardRepository.DeckStatsProjection> stats, Map<String, Instant> nextDue) {}

    public Map<String, PreparedStudy> prepare(String user, List<String> ids, String order) {
        if (ids == null || ids.isEmpty() || ids.size() > 12 || ids.stream().anyMatch(id -> id == null || id.isBlank()) ||
            order == null || !List.of("new_first", "review_first", "mixed").contains(order))
            throw new InvalidInputException("Preparación de mazos no válida");
        List<String> selected = ids.stream().distinct().toList();
        if (decks.findByIdInAndUserId(selected, user).size() != selected.size())
            throw new InvalidInputException("Mazo no disponible");
        Instant now = Instant.now();
        StudyCalendar calendar = calendars.of(user);
        Instant dayEnd = calendar.dayEnd(now);
        Queues queues = Snapshot.read(transactions, () -> new Queues(cards.findPreparedCards(user, selected, now, dayEnd, order),
            cards.getStatsForDecks(selected, now, dayEnd).stream()
                .collect(Collectors.toMap(CardRepository.DeckStatsProjection::getDeckId, value -> value)),
            cards.findNextDue(selected, now, dayEnd).stream()
                .collect(Collectors.toMap(CardRepository.NextDueProjection::getDeckId, CardRepository.NextDueProjection::getNextDue))));
        // Los mazos cuyas notas no quepan salen sin tarjetas y con hasMore: la app pide su tanda al abrirlos.
        var prepared = cardService.withNotes(user, queues.cards(), calendar);
        Map<String, PreparedStudy> result = new LinkedHashMap<>();
        for (String id : selected) {
            var items = prepared.stream().filter(item -> id.equals(item.card().getDeckId())).toList();
            var raw = queues.stats().get(id);
            var counts = raw == null ? new DeckService.DeckStats(id,0,0,0,0,0) :
                new DeckService.DeckStats(id, count(raw.getNewCount()), count(raw.getLearningCount()), count(raw.getReviewCount()),
                    count(raw.getTotalCount()), count(raw.getNoteCount()));
            // La cola cambia cuando vence algo por minutos o cuando empieza otro día de estudio.
            Instant changesAt = queues.nextDue().getOrDefault(id, dayEnd);
            long validFor = Math.max(0, Math.min(60_000, Duration.between(Instant.now(), changesAt).toMillis()));
            result.put(id, new PreparedStudy(new CardService.StudyBatch(items, counts,
                counts.newCount() + counts.learningCount() + counts.reviewCount() > items.size()), validFor));
        }
        return result;
    }
    private static long count(Long value) { return value == null ? 0 : value; }
}
