package com.loopdeck.security;

import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.event.TransactionalEventListener;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Cuentas borradas hace poco. Un JWT no se puede anular y vale hasta {@link #TOKEN_LIFETIME}: sin esto, los demás
 * dispositivos de una cuenta borrada seguían con la app abierta y vacía ese tiempo. Con el 401, la app intenta renovar
 * la sesión, no puede y sale. Va en memoria, que evita una consulta por petición: hay un solo servidor y, si se
 * reinicia justo entonces, el token caduca igualmente.
 */
public class ClosedAccounts implements OAuth2TokenValidator<Jwt> {
    /** Lo que vale un JWT desde que se emite. */
    public static final Duration TOKEN_LIFETIME = Duration.ofMinutes(15);
    /** El verificador de fechas admite un minuto de desfase. */
    private static final Duration REMEMBERED = TOKEN_LIFETIME.plusMinutes(2);
    private static final OAuth2TokenValidatorResult CLOSED =
        OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "La cuenta ya no existe", null));

    /** Se ha borrado la cuenta; se atiende cuando la transacción se confirma. */
    public record AccountClosed(String userId) {}

    private final Map<String, Instant> closed = new ConcurrentHashMap<>();

    @TransactionalEventListener
    void remember(AccountClosed event) {
        Instant now = Instant.now();
        closed.values().removeIf(at -> at.plus(REMEMBERED).isBefore(now));
        closed.put(event.userId(), now);
    }

    @Override
    public OAuth2TokenValidatorResult validate(Jwt token) {
        String subject = token.getSubject();
        return subject != null && closed.containsKey(subject) ? CLOSED : OAuth2TokenValidatorResult.success();
    }
}
