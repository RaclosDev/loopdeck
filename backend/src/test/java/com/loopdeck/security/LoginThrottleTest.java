package com.loopdeck.security;

import com.loopdeck.exception.TooManyRequestsException;
import org.junit.jupiter.api.Test;

import java.util.Collections;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

class LoginThrottleTest {
    private final LoginThrottle throttle = new LoginThrottle();

    private boolean attempt(String account, String visitor) {
        try { throttle.attempt(account, visitor); return true; } catch (TooManyRequestsException full) { return false; }
    }

    @Test
    void someoneElseFailingDoesNotLockTheOwnerOut() {
        for (int i = 0; i < 50; i++) attempt("ana@example.com", "intruso");
        assertFalse(attempt("ana@example.com", "intruso"));
        assertDoesNotThrow(() -> throttle.attempt("ana@example.com", "dueña"));
    }

    @Test
    void simultaneousAttemptsCannotPassTheLimit() throws Exception {
        try (var pool = Executors.newFixedThreadPool(16)) {
            Callable<Boolean> guess = () -> attempt("ana@example.com", "intruso");
            int accepted = 0;
            for (var result : pool.invokeAll(Collections.nCopies(200, guess))) if (result.get()) accepted++;
            assertEquals(LoginThrottle.MAX_FAILURES, accepted);
        }
    }

    @Test
    void rotatingAddressesStillHitTheLimitOfTheAccount() {
        int accepted = 0;
        for (int i = 0; i < 500; i++) if (attempt("ana@example.com", "ip" + i)) accepted++;
        assertEquals(LoginThrottle.MAX_PER_ACCOUNT, accepted);
        assertDoesNotThrow(() -> throttle.attempt("ana@example.com.ar", "ip"));
    }
}
