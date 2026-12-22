package com.loopdeck.repository;

import com.loopdeck.model.Review;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface ReviewRepository extends JpaRepository<Review, String> {
    Optional<Review> findFirstByCardIdOrderByReviewedAtDescIdDesc(String cardId);
    Optional<Review> findFirstByCardIdAndUndoneFalseOrderByReviewedAtDescIdDesc(String cardId);
    boolean existsByCardIdAndUndoneTrueAndPreviousState(String cardId, String previousState);
    List<Review> findByCardIdOrderByReviewedAtDesc(String cardId);
    List<Review> findByCardIdInAndUndoneFalseOrderByReviewedAtAsc(List<String> cardIds);
    List<Review> findByCardIdInOrderByReviewedAtAsc(List<String> cardIds);

    interface SlotProjection { Instant getSlot(); long getTotal(); long getRemembered(); }

    /**
     * Repasos no deshechos de la cuenta agrupados por cuartos de hora. El día al que pertenece cada uno lo decide
     * {@code StudyDay} en la zona de la cuenta: ninguna zona horaria se desplaza en fracciones menores.
     */
    @Query(nativeQuery = true, value =
            "SELECT date_bin('15 minutes', r.reviewed_at, TIMESTAMP '2000-01-01') AT TIME ZONE 'UTC' AS slot, " +
            "COUNT(*) AS total, COUNT(*) FILTER (WHERE r.rating > 1) AS remembered " +
            "FROM decks d JOIN cards c ON c.deck_id = d.id JOIN reviews r ON r.card_id = c.id " +
            "WHERE d.user_id = :userId AND r.undone = FALSE GROUP BY 1")
    List<SlotProjection> countBySlot(@Param("userId") String userId);
}
