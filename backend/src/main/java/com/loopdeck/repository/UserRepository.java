package com.loopdeck.repository;

import com.loopdeck.model.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface UserRepository extends JpaRepository<User, String> {
    Optional<User> findByEmail(String email);
    Optional<User> findByGoogleId(String googleId);
    boolean existsByEmail(String email);

    /** La contraseña guardada ahora mismo, aunque la cuenta ya se haya leído antes en esta transacción. */
    @Query("select u.passwordHash from User u where u.id = :id")
    Optional<String> findPasswordHashById(@Param("id") String id);

    @Query("select u.timeZone from User u where u.id = :id")
    Optional<String> findTimeZone(@Param("id") String id);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update User u set u.timeZone = :timeZone where u.id = :id")
    int updateTimeZone(@Param("id") String id, @Param("timeZone") String timeZone);

    /** Apunta la versión de la app de Android con la que se ha abierto la cuenta. @return filas cambiadas */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update User u set u.androidAppVersion = :version, u.androidAppSeenAt = :seenAt where u.id = :id")
    int recordAndroidAppVersion(@Param("id") String id, @Param("version") int version, @Param("seenAt") Instant seenAt);
}
