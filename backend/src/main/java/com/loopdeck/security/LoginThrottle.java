package com.loopdeck.security;

import com.loopdeck.exception.TooManyRequestsException;
import org.springframework.stereotype.Component;

import java.util.Locale;

/**
 * Tope de intentos de contraseña por cuenta. Cada intento se apunta antes de comprobar la contraseña, para que muchos a
 * la vez no se cuelen, y un acierto borra los de quien acierta.
 *
 * <p>Quien falla {@value #MAX_FAILURES} veces se bloquea él, no la cuenta: si no, cualquiera que supiera el correo de otra
 * persona podría impedirle entrar. Un segundo tope, mayor y para toda la cuenta, frena a quien rota de dirección.
 */
@Component
public class LoginThrottle {

    static final int MAX_FAILURES = 10;
    static final int MAX_PER_ACCOUNT = 100;
    static final long WINDOW_MS = 5 * 60_000L;

    private final SlidingWindowLimiter attempts = new SlidingWindowLimiter(WINDOW_MS);

    /** Apunta un intento de {@code visitor} contra la cuenta, o lanza 429 si ya acumula demasiados. */
    public void attempt(String account, String visitor) {
        long now = System.currentTimeMillis();
        if (!attempts.tryAcquire(key(account) + visitor, MAX_FAILURES, now)
                || !attempts.tryAcquire(key(account) + "\n", MAX_PER_ACCOUNT, now)) {
            throw new TooManyRequestsException("Demasiados intentos. Inténtalo de nuevo en unos minutos");
        }
    }

    /** Ha acertado: sus fallos anteriores ya no cuentan. Los de otros, sí. */
    public void succeeded(String account, String visitor) {
        attempts.clear(key(account) + visitor);
    }

    /** La cuenta tiene otra contraseña: los intentos anteriores, de quien sean, dejan de contar. */
    public void reset(String account) {
        attempts.clearStartingWith(key(account));
    }

    /** Termina en un salto de línea, que ningún correo lleva: una cuenta no puede ser el principio de otra. */
    private static String key(String account) {
        return (account == null ? "" : account.trim().toLowerCase(Locale.ROOT)) + "\n";
    }
}
