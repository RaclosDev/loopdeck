package com.loopdeck.repository;

import com.loopdeck.model.Note;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface NoteRepository extends JpaRepository<Note, String> {
    List<Note> findByDeckId(String deckId);
    List<Note> findByUserId(String userId);
    List<Note> findByIdInOrderByIdAsc(List<String> ids);
    long countByUserId(String userId);
    /** Lo que ocupa el texto de las notas de la cuenta, sin leerlo. */
    @org.springframework.data.jpa.repository.Query(nativeQuery = true,
        value = "SELECT COALESCE(SUM(n.content_bytes), 0) FROM notes n WHERE n.user_id = :userId")
    long sumContentBytesByUserId(@org.springframework.data.repository.query.Param("userId") String userId);
    @org.springframework.data.jpa.repository.Query(nativeQuery = true,
        value = "SELECT COUNT(*) FROM cards c JOIN decks d ON d.id = c.deck_id WHERE d.user_id = :userId")
    long countCardsByUserId(@org.springframework.data.repository.query.Param("userId") String userId);
    Optional<Note> findByIdAndUserId(String id, String userId);

    void deleteByDeckId(String deckId);
}
