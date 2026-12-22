package com.loopdeck.service;

import com.loopdeck.exception.ConflictException;
import com.loopdeck.exception.InvalidInputException;
import com.loopdeck.security.SecureTokens;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Arrays;
import java.util.Optional;
import java.util.UUID;

/**
 * Claves de las peticiones de crear, para que repetir una cuya respuesta se perdió devuelva lo ya creado. La
 * clave se reserva en la misma transacción que crea el recurso: si algo falla, no queda gastada, y si llegan dos
 * iguales a la vez, la segunda espera a la primera.
 */
@Component
public class IdempotencyKeys {
    static final int RETENTION_DAYS = 30;

    private final JdbcTemplate jdbc;

    public IdempotencyKeys(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Reserva la clave para esta acción. Devuelve el id de lo que ya se creó con ella, o vacío si es la primera
     * vez; en ese caso hay que llamar después a {@link #complete}. La misma clave con otro contenido es un
     * conflicto: responder con lo antiguo haría creer que se ha guardado lo nuevo.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<String> claim(String user, String key, String action, Object... content) {
        String id = normalize(key);
        String hash = SecureTokens.hash(Arrays.deepToString(content));
        int inserted = jdbc.update("INSERT INTO idempotency_keys(user_id, request_key, action, request_hash) VALUES (?,?,?,?) "
                + "ON CONFLICT (user_id, request_key) DO NOTHING", user, id, action, hash);
        if (inserted > 0) return Optional.empty();
        String resource = jdbc.query("SELECT resource_id FROM idempotency_keys WHERE user_id = ? AND request_key = ? AND action = ? AND request_hash = ?",
                rows -> rows.next() ? rows.getString(1) : null, user, id, action, hash);
        if (resource == null) throw new ConflictException("Esta acción ya se guardó con otro contenido. Actualiza y vuelve a intentarlo");
        return Optional.of(resource);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void complete(String user, String key, String resourceId) {
        jdbc.update("UPDATE idempotency_keys SET resource_id = ? WHERE user_id = ? AND request_key = ?", resourceId, user, normalize(key));
    }

    static ConflictException alreadyDeleted() {
        return new ConflictException("Ya se había guardado y después se borró");
    }

    private static String normalize(String key) {
        try {
            String id = UUID.fromString(key).toString();
            if (id.equalsIgnoreCase(key)) return id;
        } catch (IllegalArgumentException ex) {
            // Cae al error de abajo.
        }
        throw new InvalidInputException("Clave de idempotencia no válida");
    }

    @Scheduled(cron = "0 1 4 * * *", zone = "Europe/Madrid")
    @Transactional
    public int purgeOld() {
        return jdbc.update("DELETE FROM idempotency_keys WHERE created_at < now() - make_interval(days => ?)", RETENTION_DAYS);
    }
}
