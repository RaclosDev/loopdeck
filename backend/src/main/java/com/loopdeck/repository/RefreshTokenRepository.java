package com.loopdeck.repository;

import com.loopdeck.model.RefreshToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, Long> {
    Optional<RefreshToken> findByToken(String token);

    /** Solo la cuenta, sin cargar el token: hay que bloquear la cuenta antes de leerlo. */
    @Query("SELECT t.userId FROM RefreshToken t WHERE t.token = :token")
    Optional<String> findUserIdByToken(@Param("token") String token);

    /**
     * Pone en fila todo lo que cambia las sesiones de una cuenta. Bloquear solo los tokens no basta: cerrar todas
     * las sesiones no vería el sucesor que otra petición está creando en ese momento, y sobreviviría.
     */
    @Query(value = "SELECT u.id FROM users u WHERE u.id = :userId FOR UPDATE", nativeQuery = true)
    Optional<String> lockAccount(@Param("userId") String userId);

    /** Sucesores directos de un token ya rotado. */
    List<RefreshToken> findByFamilyIdAndParentId(String familyId, Long parentId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM RefreshToken t WHERE t.userId = :userId")
    int deleteByUserId(@Param("userId") String userId);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM RefreshToken t WHERE t.familyId = :familyId")
    int deleteByFamilyId(@Param("familyId") String familyId);

    @Modifying
    @Query("DELETE FROM RefreshToken t WHERE t.expiryDate < :now")
    int deleteExpiredBefore(@Param("now") Instant now);
}
