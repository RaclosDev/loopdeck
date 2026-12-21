package com.loopdeck.repository;

import com.loopdeck.model.Note;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.domain.Pageable;
import java.util.List;
import java.util.Optional;

public interface NoteRepository extends JpaRepository<Note, String> {
    List<Note> findByDeckId(String deckId);
    List<Note> findByDeckIdOrderByCreatedAtDesc(String deckId);
    List<Note> findByUserId(String userId);
    /** Página de notas de la cuenta por id (paginación por clave), para recorrerlas sin cargarlas todas. */
    List<Note> findByUserIdAndIdGreaterThanOrderByIdAsc(String userId, String afterId, Pageable page);
    long countByUserId(String userId);
    /** Lo que ocupa en disco el contenido de las notas de la cuenta; mirar el tamaño no descomprime las grandes. */
    @org.springframework.data.jpa.repository.Query(nativeQuery = true,
        value = "SELECT COALESCE(SUM(pg_column_size(n.fields_json)), 0) FROM notes n WHERE n.user_id = :userId")
    long sumContentBytesByUserId(@org.springframework.data.repository.query.Param("userId") String userId);
    Optional<Note> findByIdAndUserId(String id, String userId);

    void deleteByDeckId(String deckId);
}
