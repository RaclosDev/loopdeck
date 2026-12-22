package com.loopdeck.controller;

import com.loopdeck.config.SpaRoutes;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Errores de la interfaz en el navegador de quien la usa: una línea {@code client_error} en el registro, sin usuario
 * ni IP. Llega sin sesión y de cualquiera, así que cada campo se recorta y se limpia: ni saltos de línea u otros
 * caracteres invisibles que falseen el registro, ni correos, parámetros de una dirección o identificadores que un mensaje de error pueda arrastrar.
 */
@RestController
@RequestMapping("/api/client-errors")
public class ClientErrorsController {
    private static final Logger log = LoggerFactory.getLogger(ClientErrorsController.class);

    public record ClientError(String kind, String message, String route, String version, String device) {}

    @PostMapping
    public ResponseEntity<Void> record(@RequestBody ClientError error) {
        log.warn("client_error kind={} route={} device={} version={} message=\"{}\"",
            word(error.kind(), 30), SpaRoutes.screenOf(error.route() == null ? "" : error.route()).orElse(SpaRoutes.OTHER),
            word(error.device(), 20), word(error.version(), 64), clean(error.message(), 300));
        return ResponseEntity.noContent().build();
    }

    /** Un valor corto sin espacios ni símbolos con los que imitar otro campo. */
    private static String word(String value, int max) {
        return value == null || value.isBlank() ? "-" : cut(value.replaceAll("[^\\p{Alnum}._-]", ""), max);
    }

    static String clean(String message, int max) {
        if (message == null || message.isBlank()) return "-";
        return cut(cut(message, 2_000)
            .replaceAll("[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}\"]+", " ")
            .replaceAll("[?#][^\\s?#]*=\\S*", "?…")
            .replaceAll("[^\\s@]+@[^\\s@]+", "[correo]")
            .replaceAll("[A-Za-z0-9_.-]{24,}", "[id]")
            .strip(), max);
    }

    private static String cut(String text, int max) {
        return text.length() > max ? text.substring(0, max) : text;
    }
}
