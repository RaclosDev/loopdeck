package com.loopdeck.repository;

import com.loopdeck.model.Deck;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;

public interface DeckRepository extends JpaRepository<Deck, String> {
    List<Deck> findByUserIdOrderByNameAsc(String userId);
    Optional<Deck> findByIdAndUserId(String id, String userId);
    List<Deck> findByIdInAndUserId(List<String> ids, String userId);
    long countByUserId(String userId);

    /**
     * Pone en fila, hasta que acabe la transacción, lo que añade contenido a la cuenta: hay que llamarlo antes de sumar
     * lo que ya tiene, o varias peticiones a la vez verían todas el mismo hueco y pasarían del tope. Debe ser lo
     * primero que bloquee la transacción. No estorba a los repasos ni a leer.
     */
    @Query(value = "SELECT u.id FROM users u WHERE u.id = :userId FOR NO KEY UPDATE", nativeQuery = true)
    Optional<String> lockAccountContent(@Param("userId") String userId);
}
