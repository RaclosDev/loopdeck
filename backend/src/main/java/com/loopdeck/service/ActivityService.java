package com.loopdeck.service;

import com.loopdeck.repository.CardRepository;
import com.loopdeck.repository.ReviewRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.TreeMap;
import java.util.stream.IntStream;

/** Lo que se ha repasado, por día de estudio ({@link StudyDay}) y en la zona horaria de la cuenta. */
@Service
@RequiredArgsConstructor
public class ActivityService {
    private static final int CHART_DAYS = 7;
    private static final int ACCURACY_DAYS = 30;

    private final ReviewRepository reviews;
    private final CardRepository cards;
    private final StudyCalendars calendars;

    public record Day(LocalDate date, long reviews) {}

    /**
     * @param streak   días seguidos repasando, hasta hoy o, si hoy aún no se ha empezado, hasta ayer
     * @param accuracy porcentaje de respuestas que no fueron «Olvidada» en 30 días; {@code null} si no hay ninguna
     * @param days     los últimos siete días, el más antiguo primero y también los que no tienen repasos
     * @param failed   si alguna tarjeta se ha fallado al repasarla
     */
    public record Activity(int streak, Integer accuracy, List<Day> days, boolean failed) {}

    @Transactional(readOnly = true)
    public Activity of(String userId, Instant now) {
        var zone = calendars.of(userId).zone();
        LocalDate today = StudyDay.dateOf(now, zone);
        LocalDate accuracyFrom = today.minusDays(ACCURACY_DAYS - 1L);

        var perDay = new TreeMap<LocalDate, Long>();
        long answered = 0, remembered = 0;
        for (var slot : reviews.countBySlot(userId)) {
            LocalDate date = StudyDay.dateOf(slot.getSlot(), zone);
            perDay.merge(date, slot.getTotal(), Long::sum);
            if (!date.isBefore(accuracyFrom)) {
                answered += slot.getTotal();
                remembered += slot.getRemembered();
            }
        }

        int streak = 0;
        LocalDate day = perDay.containsKey(today) ? today : today.minusDays(1);
        for (; perDay.containsKey(day); day = day.minusDays(1)) streak++;

        List<Day> days = IntStream.range(0, CHART_DAYS)
                .mapToObj(i -> today.minusDays(CHART_DAYS - 1L - i))
                .map(date -> new Day(date, perDay.getOrDefault(date, 0L)))
                .toList();
        return new Activity(streak, answered == 0 ? null : Math.round(100f * remembered / answered), days,
                cards.anyFailed(userId));
    }
}
