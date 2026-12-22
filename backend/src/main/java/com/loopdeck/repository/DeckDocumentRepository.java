package com.loopdeck.repository;

import com.loopdeck.model.DeckDocument;
import com.loopdeck.model.DeckDocumentInfo;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface DeckDocumentRepository extends JpaRepository<DeckDocument, String> {
    /** Qué mazos tienen documento, sin cargar su contenido. */
    @org.springframework.data.jpa.repository.Query("SELECT d.deckId FROM DeckDocument d WHERE d.deckId IN :deckIds")
    java.util.List<String> findDeckIdsWithDocument(
        @org.springframework.data.repository.query.Param("deckIds") java.util.List<String> deckIds);

    /** Los datos del documento, sin cargar su contenido. */
    @org.springframework.data.jpa.repository.Query(nativeQuery = true, value =
        "SELECT d.file_name AS \"fileName\", d.content_type AS \"contentType\", octet_length(d.file_data) AS \"size\", "
        + "CAST(d.xmin AS text) AS \"version\" FROM deck_documents d WHERE d.deck_id = :deckId")
    java.util.Optional<DeckDocumentInfo> findInfo(@org.springframework.data.repository.query.Param("deckId") String deckId);

    /** Un trozo del archivo desde el byte {@code start} (el primero es el 1), o null si ya no es esa versión. */
    @org.springframework.data.jpa.repository.Query(nativeQuery = true, value =
        "SELECT substring(d.file_data FROM :start FOR :length) FROM deck_documents d "
        + "WHERE d.deck_id = :deckId AND CAST(d.xmin AS text) = :version")
    byte[] readChunk(
        @org.springframework.data.repository.query.Param("deckId") String deckId,
        @org.springframework.data.repository.query.Param("version") String version,
        @org.springframework.data.repository.query.Param("start") int start,
        @org.springframework.data.repository.query.Param("length") int length);

    /** Borra el documento sin cargar su contenido, como haría {@code deleteById}. */
    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.data.jpa.repository.Query("DELETE FROM DeckDocument d WHERE d.deckId = :deckId")
    void deleteByDeckId(@org.springframework.data.repository.query.Param("deckId") String deckId);

    /** Bytes de documentos de la cuenta sin contar el del mazo indicado (que una subida nueva reemplaza). */
    @org.springframework.data.jpa.repository.Query(nativeQuery = true, value =
        "SELECT COALESCE(SUM(octet_length(d.file_data)), 0) FROM deck_documents d JOIN decks k ON k.id = d.deck_id "
        + "WHERE k.user_id = :userId AND d.deck_id <> :deckId")
    long sumBytesByUserExcludingDeck(
        @org.springframework.data.repository.query.Param("userId") String userId,
        @org.springframework.data.repository.query.Param("deckId") String deckId);
}
