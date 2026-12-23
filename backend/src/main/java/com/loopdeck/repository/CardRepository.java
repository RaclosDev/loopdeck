package com.loopdeck.repository;

import com.loopdeck.model.Card;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.domain.Pageable;
import java.time.Instant;
import java.util.List;

public interface CardRepository extends JpaRepository<Card, String> {
    /** Primer criterio de orden de toda cola de estudio: lo que está en aprendizaje y ya vence va delante de lo demás. */
    String LEARNING_DUE_FIRST = "CASE WHEN c.state IN ('learning','relearning') AND c.due <= :now THEN 0 ELSE 1 END";

    /**
     * Qué toca estudiar ahora. Una tarjeta de repaso con intervalo de un día o más vence con el día de estudio
     * entero (antes de {@code :dayEnd}), no a la hora a la que se repasó la última vez; lo demás (aprendizaje y
     * aplazamientos a mano de menos de un día), en su minuto exacto.
     */
    String DUE = "(c.due <= :now OR (c.state = 'review' AND c.due < :dayEnd AND c.interval_days >= 1))";
    /** Lo mismo que {@link #DUE}, con los nombres de la entidad. */
    String DUE_JPQL = "(c.due <= :now OR (c.state = 'review' AND c.due < :dayEnd AND c.intervalDays >= 1))";

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM Card c WHERE c.id = :id")
    java.util.Optional<Card> findLockedById(@Param("id") String id);

    /**
     * Bloquea la nota de una tarjeta de esa cuenta antes de repasarla y devuelve su id. Repasar escribe también en las
     * hermanas, así que dos a la vez se esperarían la una a la otra si cada una empezara por su tarjeta. El mazo va
     * primero, compartido, porque borrarlo empieza por él y baja después a notas y tarjetas.
     */
    @Query(value = "SELECT n.id FROM cards c JOIN decks d ON d.id = c.deck_id JOIN notes n ON n.id = c.note_id " +
        "WHERE c.id = :cardId AND d.user_id = :userId FOR KEY SHARE OF d FOR NO KEY UPDATE OF n", nativeQuery = true)
    java.util.Optional<String> lockNoteOfCard(@Param("cardId") String cardId, @Param("userId") String userId);

    List<Card> findByNoteId(String noteId);

    List<Card> findByDeckId(String deckId);

    /** Página de tarjetas de un mazo por id (paginación por clave). */
    List<Card> findByDeckIdAndIdGreaterThanOrderByIdAsc(String deckId, String afterId, Pageable page);

    /** Solo los ids, para recorrer las tarjetas de un mazo sin cargarlas. */
    @Query("SELECT c.id FROM Card c WHERE c.deckId = :deckId AND c.id > :afterId ORDER BY c.id")
    List<String> findIdsByDeckIdAfter(@Param("deckId") String deckId, @Param("afterId") String afterId, Pageable page);

    @Query("SELECT c FROM Card c " +
           "WHERE c.deckId = :deckId AND c.suspended = false AND c.buried = false " +
           "AND (c.state = 'new' OR " + DUE_JPQL + ") " +
           "ORDER BY " + LEARNING_DUE_FIRST + ", c.due ASC LIMIT :limit")
    List<Card> findDueCardsByDeckId(@Param("deckId") String deckId, @Param("now") Instant now, @Param("dayEnd") Instant dayEnd, @Param("limit") int limit);

    /**
     * Claves de orden de una cola de estudio (aprendizaje vencido primero, luego el orden elegido, luego al azar
     * si es «mixed»). Se calculan una vez por fila para poder ordenar con ellas y también elegir una sola
     * tarjeta por nota: el azar no puede evaluarse dos veces.
     */
    String STUDY_KEYS = LEARNING_DUE_FIRST + " AS k1, " +
        "CASE WHEN :studyOrder = 'new_first' AND c.state = 'new' THEN 0 WHEN :studyOrder = 'review_first' AND c.state = 'review' THEN 0 " +
        "WHEN :studyOrder IN ('new_first','review_first') THEN 1 ELSE 0 END AS k2, " +
        "CASE WHEN :studyOrder = 'mixed' THEN random() ELSE 0 END AS k3";
    String STUDY_ORDER = "r.k1, r.k2, r.k3, r.due, r.id";

    /** Cola de un mazo: como mucho una tarjeta por nota (las hermanas esperan a otra tanda o a otro día). */
    @Query(value = "SELECT t.* FROM (SELECT r.*, ROW_NUMBER() OVER (PARTITION BY r.note_id ORDER BY " + STUDY_ORDER + ") AS rn FROM " +
        "(SELECT c.*, " + STUDY_KEYS + " FROM cards c WHERE c.deck_id = :deckId AND c.suspended = false AND c.buried = false " +
        "AND (c.state = 'new' OR " + DUE + ")) r) t WHERE t.rn = 1 ORDER BY t.k1, t.k2, t.k3, t.due, t.id LIMIT :limit", nativeQuery = true)
    List<Card> findStudyBatch(@Param("deckId") String deckId, @Param("now") Instant now, @Param("dayEnd") Instant dayEnd, @Param("limit") int limit, @Param("studyOrder") String studyOrder);

    /**
     * Lo mismo que {@link #findStudyBatch} en un mazo con límite de nuevas: solo entran {@code :newLeft}, una por nota.
     * Son siempre las mismas aunque el orden sea al azar: si cambiaran, cada tanda de una sesión traería otras.
     */
    @Query(value = "SELECT t.* FROM (SELECT r.*, ROW_NUMBER() OVER (PARTITION BY r.note_id ORDER BY " + STUDY_ORDER + ") AS rn FROM " +
        "(SELECT c.*, " + STUDY_KEYS + " FROM cards c WHERE c.deck_id = :deckId AND c.suspended = false AND c.buried = false " +
        "AND ((c.state <> 'new' AND " + DUE + ") OR c.id IN (SELECT a.id FROM (SELECT DISTINCT ON (x.note_id) x.id, x.due FROM cards x " +
        "WHERE x.deck_id = :deckId AND x.state = 'new' AND x.suspended = false AND x.buried = false ORDER BY x.note_id, x.due, x.id) a " +
        "ORDER BY a.due, a.id LIMIT :newLeft))) r) t WHERE t.rn = 1 ORDER BY t.k1, t.k2, t.k3, t.due, t.id LIMIT :limit", nativeQuery = true)
    List<Card> findLimitedStudyBatch(@Param("deckId") String deckId, @Param("now") Instant now, @Param("dayEnd") Instant dayEnd, @Param("limit") int limit,
        @Param("studyOrder") String studyOrder, @Param("newLeft") long newLeft);

    interface StartedProjection { String getDeckId(); long getStarted(); }
    /** Nuevas que se han empezado desde {@code :dayStart} en cada mazo. Las que se han deshecho no cuentan. */
    @Query(value = "SELECT c.deck_id AS \"deckId\", COUNT(DISTINCT c.id) AS started FROM cards c JOIN reviews r ON r.card_id = c.id " +
        "WHERE c.deck_id IN (:deckIds) AND c.state <> 'new' AND r.undone = FALSE AND r.reviewed_at >= :dayStart " +
        "AND r.previous_state->>'state' = 'new' GROUP BY c.deck_id", nativeQuery = true)
    List<StartedProjection> countStarted(@Param("deckIds") List<String> deckIds, @Param("dayStart") Instant dayStart);

    /** Entierra las hermanas nuevas o de repaso de una tarjeta recién repasada. */
    @Modifying(flushAutomatically = true)
    @Query("UPDATE Card c SET c.buried = true, c.buriedAt = :now WHERE c.noteId = :noteId AND c.id <> :cardId " +
        "AND c.suspended = false AND c.buried = false AND c.state IN ('new','review')")
    int burySiblings(@Param("noteId") String noteId, @Param("cardId") String cardId, @Param("now") Instant now);

    /** Devuelve las de la cuenta enterradas antes de {@code dayStart} (o sin fecha, por si alguna quedó de antes). */
    @Modifying
    @Query("UPDATE Card c SET c.buried = false, c.buriedAt = null WHERE c.buried = true AND (c.buriedAt IS NULL OR c.buriedAt < :dayStart) " +
        "AND c.deckId IN (SELECT d.id FROM Deck d WHERE d.userId = :userId)")
    int unburyBefore(@Param("userId") String userId, @Param("dayStart") Instant dayStart);

    void deleteByNoteId(String noteId);

    /** Dos primeras tarjetas de cada mazo, de notas distintas, con el mismo orden que {@link #findStudyBatch}. */
    @Query(value = "SELECT c.* FROM decks d CROSS JOIN LATERAL (SELECT t.* FROM (SELECT r.*, ROW_NUMBER() OVER (PARTITION BY r.note_id ORDER BY " + STUDY_ORDER + ") AS rn FROM " +
        "(SELECT c.*, " + STUDY_KEYS + " FROM cards c WHERE c.deck_id = d.id AND c.suspended = false AND c.buried = false " +
        "AND (c.state = 'new' OR " + DUE + ")) r) t WHERE t.rn = 1 ORDER BY t.k1, t.k2, t.k3, t.due, t.id LIMIT 2) c " +
        "WHERE d.user_id = :userId AND d.id IN (:deckIds) ORDER BY d.id, c.k1, c.k2, c.k3, c.due, c.id", nativeQuery = true)
    List<Card> findPreparedCards(@Param("userId") String userId, @Param("deckIds") List<String> deckIds,
        @Param("now") Instant now, @Param("dayEnd") Instant dayEnd, @Param("studyOrder") String studyOrder);

    /**
     * Próximo vencimiento dentro del día de cada mazo: solo lo que va por minutos. Las de repaso entran todas a la
     * vez al empezar el siguiente día de estudio, que quien llama ya conoce.
     */
    interface NextDueProjection { String getDeckId(); Instant getNextDue(); }
    @Query("SELECT c.deckId as deckId, MIN(c.due) as nextDue FROM Card c WHERE c.deckId IN :deckIds " +
        "AND c.suspended=false AND c.buried=false AND c.state <> 'new' AND c.due > :now AND c.due < :dayEnd " +
        "AND (c.state <> 'review' OR c.intervalDays < 1) GROUP BY c.deckId")
    List<NextDueProjection> findNextDue(@Param("deckIds") List<String> deckIds, @Param("now") Instant now, @Param("dayEnd") Instant dayEnd);

    /** Si alguna tarjeta de la cuenta se ha fallado al repasarla. */
    @Query("SELECT COUNT(c) > 0 FROM Card c WHERE c.lapses > 0 AND c.suspended = false AND c.deckId IN (SELECT d.id FROM Deck d WHERE d.userId = :userId)")
    boolean anyFailed(@Param("userId") String userId);

    void deleteByDeckId(String deckId);

    interface CardStateProjection {
        String getNoteId();
        String getState();
    }

    @Query("SELECT c.noteId as noteId, c.state as state FROM Card c WHERE c.deckId = :deckId AND c.suspended = false")
    List<CardStateProjection> findCardStatesByDeckId(@Param("deckId") String deckId);

    @Query("SELECT c.noteId as noteId, c.state as state FROM Card c WHERE c.noteId IN :noteIds AND c.suspended = false")
    List<CardStateProjection> findCardStatesByNoteIds(@Param("noteIds") List<String> noteIds);

    interface DeckStatsProjection {
        String getDeckId();
        Long getNewCount();
        Long getLearningCount();
        Long getReviewCount();
        Long getTotalCount();
        Long getNoteCount();
    }

    @Query("SELECT c.deckId as deckId, " +
           "SUM(CASE WHEN c.suspended = false AND c.buried = false AND c.state = 'new' THEN 1 ELSE 0 END) as newCount, " +
           "SUM(CASE WHEN c.suspended = false AND c.buried = false AND (c.state = 'learning' OR c.state = 'relearning') AND c.due <= :now THEN 1 ELSE 0 END) as learningCount, " +
           "SUM(CASE WHEN c.suspended = false AND c.buried = false AND c.state = 'review' AND " + DUE_JPQL + " THEN 1 ELSE 0 END) as reviewCount, " +
           "COUNT(*) as totalCount, " +
           "COUNT(DISTINCT c.noteId) as noteCount " +
           "FROM Card c " +
           "WHERE c.deckId IN :deckIds " +
           "GROUP BY c.deckId")
    List<DeckStatsProjection> getStatsForDecks(@Param("deckIds") List<String> deckIds, @Param("now") Instant now, @Param("dayEnd") Instant dayEnd);
}
