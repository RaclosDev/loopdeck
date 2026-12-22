package com.loopdeck.service;

import com.loopdeck.TestcontainersConfiguration;
import com.loopdeck.exception.ConflictException;
import com.loopdeck.exception.ReauthenticationException;
import com.loopdeck.security.SecureTokens;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Nada pedido o empezado con la credencial antigua sirve para entrar después de cambiarla. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class AccountAccessIntegrationTest {
    private static final String OLD = "clave-antigua-1";
    private static final String NEW = "clave-nueva-1";

    @Autowired AuthService auth;
    @Autowired PasskeyService passkeys;
    @Autowired PasswordResetService resets;
    @Autowired PasswordEncoder encoder;
    @Autowired TransactionTemplate transactions;
    @Autowired JdbcTemplate jdbc;
    private String userId;
    private String email;

    @BeforeEach void seedUser() {
        userId = UUID.randomUUID().toString();
        email = userId + "@example.invalid";
        jdbc.update("INSERT INTO users(id,email,name,password_hash) VALUES (?,?,?,?)", userId, email, "Acceso", encoder.encode(OLD));
    }

    @AfterEach void cleanUser() {
        jdbc.update("DELETE FROM users WHERE id = ?", userId);
    }

    @ParameterizedTest
    @ValueSource(strings = {"recuperar", "cambiar", "cerrar"})
    void aPasskeyRequestedBeforeAnnullingAccessCannotBeFinishedAfterwards(String way) {
        String pending = passkeys.startRegistration(userId, OLD, null).requestId();
        String link = insertResetLink();

        annul(way, link);

        assertEquals(0, count("passkey_challenges"));
        ConflictException error = assertThrows(ConflictException.class,
                () -> passkeys.finishRegistration(userId, pending, "{}", "intrusa"));
        assertEquals("Ha pasado demasiado tiempo. Vuelve a intentarlo.", error.getMessage());
    }

    @Test void anIntruderChangingThePasswordCannotBlockTheRecoveryLink() {
        String link = insertResetLink();
        auth.changePassword(userId, OLD, "clave-del-intruso", true);
        auth.logoutAll(userId, true);
        resets.confirm(link, NEW);
        assertEquals(email, auth.login(new AuthService.LoginRequest(email, NEW), "ip").user().email());
    }

    @Test void linkingGoogleAlsoAnnulsPendingPasskeys() {
        passkeys.startRegistration(userId, OLD, null);
        transactions.executeWithoutResult(status -> auth.processGoogleUser("google-" + userId, email, "Acceso"));
        assertEquals(0, count("passkey_challenges"));
    }

    @Test void aLoginCheckedWithTheOldPasswordDoesNotOutliveTheChange() throws Exception {
        assertLosesTheRace(IllegalArgumentException.class, () -> auth.login(new AuthService.LoginRequest(email, OLD), "ip"));
        assertEquals(0, count("refresh_tokens"));
    }

    @Test void aPasswordChangeInFlightDoesNotOverwriteTheNewOne() throws Exception {
        assertLosesTheRace(ReauthenticationException.class, () -> auth.changePassword(userId, OLD, "clave-del-intruso", false));
        assertTrue(encoder.matches(NEW, jdbc.queryForObject("SELECT password_hash FROM users WHERE id=?", String.class, userId)));
    }

    @Test void aPasskeyRequestInFlightDoesNotOutliveTheChange() throws Exception {
        assertLosesTheRace(ReauthenticationException.class, () -> passkeys.startRegistration(userId, OLD, null));
        assertEquals(0, count("passkey_challenges"));
    }

    /**
     * Cambia la contraseña en una transacción que sigue abierta mientras {@code intruder} comprueba la antigua, y
     * comprueba que, al confirmarse el cambio, al intruso se le rechaza.
     */
    private void assertLosesTheRace(Class<? extends Exception> expected, Runnable intruder) throws Exception {
        CountDownLatch changed = new CountDownLatch(1);
        CountDownLatch commit = new CountDownLatch(1);
        var owner = CompletableFuture.runAsync(() -> transactions.executeWithoutResult(status -> {
            jdbc.queryForObject("SELECT id FROM users WHERE id=? FOR UPDATE", String.class, userId);
            jdbc.update("UPDATE users SET password_hash=? WHERE id=?", encoder.encode(NEW), userId);
            changed.countDown();
            await(commit);
        }));
        await(changed);
        var attempt = CompletableFuture.runAsync(intruder);
        // El intruso tiene que haber comprobado ya la contraseña antigua y estar esperando a la cuenta.
        long limit = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
        while (jdbc.queryForObject("SELECT count(*) FROM pg_stat_activity WHERE wait_event_type='Lock' AND query ILIKE '%users%'", Integer.class) == 0) {
            if (attempt.isDone() || System.nanoTime() > limit) break;
            Thread.sleep(20);
        }
        commit.countDown();
        owner.get(20, TimeUnit.SECONDS);
        ExecutionException error = assertThrows(ExecutionException.class, () -> attempt.get(20, TimeUnit.SECONDS));
        assertInstanceOf(expected, error.getCause());
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(30, TimeUnit.SECONDS)) throw new IllegalStateException("tiempo agotado");
        } catch (InterruptedException e) {
            throw new IllegalStateException(e);
        }
    }

    private void annul(String way, String link) {
        switch (way) {
            case "recuperar" -> resets.confirm(link, NEW);
            case "cambiar" -> auth.changePassword(userId, OLD, NEW, false);
            default -> auth.logoutAll(userId, false);
        }
    }

    private String insertResetLink() {
        String plain = "enlace-" + UUID.randomUUID();
        jdbc.update("INSERT INTO password_reset_tokens(user_id,token_hash,expires_at,created_at) VALUES (?,?,?,?)",
                userId, SecureTokens.hash(plain), Timestamp.from(Instant.now().plusSeconds(600)), Timestamp.from(Instant.now()));
        return plain;
    }

    private int count(String table) {
        return jdbc.queryForObject("SELECT count(*) FROM " + table + " WHERE user_id=?", Integer.class, userId);
    }
}
