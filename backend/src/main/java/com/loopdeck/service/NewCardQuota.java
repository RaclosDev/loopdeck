package com.loopdeck.service;

import com.loopdeck.model.Deck;
import com.loopdeck.repository.CardRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Cuántas tarjetas nuevas pueden salir aún hoy en los mazos que tienen límite. Los recuentos, la cola y lo que se
 * prepara de antemano salen de aquí, para que digan lo mismo. Los mazos sin límite no aparecen ni cuestan nada.
 */
@Component
@RequiredArgsConstructor
class NewCardQuota {
    private final CardRepository cards;

    Map<String, Long> left(List<Deck> decks, StudyCalendar calendar, Instant now) {
        List<Deck> limited = decks.stream().filter(deck -> deck.getNewPerDay() != null).toList();
        if (limited.isEmpty()) return Map.of();
        var started = cards.countStarted(limited.stream().map(Deck::getId).toList(), calendar.dayStart(now)).stream()
            .collect(Collectors.toMap(CardRepository.StartedProjection::getDeckId, CardRepository.StartedProjection::getStarted));
        return limited.stream().collect(Collectors.toMap(Deck::getId,
            deck -> Math.max(0, deck.getNewPerDay() - started.getOrDefault(deck.getId(), 0L))));
    }
}
