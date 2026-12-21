package com.loopdeck.controller;

import com.loopdeck.config.WebConfig;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.util.DigestUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.Map;

/**
 * Versión desplegada: el commit, que da el proveedor o {@code APP_VERSION}. Es la misma tras un reinicio, así la app
 * solo se actualiza cuando hay algo nuevo. Sin esa variable sirve la huella de index.html, que cambia con cada
 * compilación de la interfaz.
 */
@RestController
@RequestMapping("/api/version")
public class VersionController {

    private final String version;

    public VersionController(@Value("${app.version:}") String commit) throws IOException {
        if (!commit.isBlank()) {
            version = commit.trim();
        } else if (WebConfig.INDEX.exists()) {
            try (var index = WebConfig.INDEX.getInputStream()) {
                version = DigestUtils.md5DigestAsHex(index);
            }
        } else {
            version = "dev";
        }
    }

    @GetMapping
    public ResponseEntity<Map<String, String>> getVersion() {
        return ResponseEntity.ok(Map.of("version", version));
    }
}
