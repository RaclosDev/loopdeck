package com.loopdeck.controller;

import com.loopdeck.config.SpaRoutes;
import com.loopdeck.service.VitalMetrics;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Velocidad de carga medida en los dispositivos de quien usa la app (Core Web Vitals). Cada medida
 * se escribe en el registro del servidor como una línea {@code web_vital} y suma uno en un recuento
 * diario ({@link VitalMetrics}); no lleva usuario, IP ni contenido. Cada campo solo admite valores de una
 * lista cerrada o un patrón estricto, así que nada de lo que mande el navegador puede colarse en el registro.
 */
@RestController
@RequestMapping("/api/vitals")
public class VitalsController {

    private static final Logger log = LoggerFactory.getLogger(VitalsController.class);

    /** Una visita larga puede medir varias pantallas; de sobra. */
    private static final int MAX_BATCH = 20;

    private final VitalMetrics metrics;

    public VitalsController(VitalMetrics metrics) {
        this.metrics = metrics;
    }

    public record VitalBody(
        @NotNull @Pattern(regexp = "LCP|INP|CLS|FCP|TTFB") String name,
        @NotNull @DecimalMin("0") @DecimalMax("600000") Double value,
        @NotNull @Pattern(regexp = "good|needs-improvement|poor") String rating,
        /** Ruta con los identificadores sustituidos por {@code :id}, sin parámetros. */
        @NotNull @Pattern(regexp = "/[a-z/:]{0,80}") String route,
        @NotNull @Pattern(regexp = "mobile|desktop") String device,
        @NotNull @Pattern(regexp = "slow-2g|2g|3g|4g|unknown") String connection,
        boolean installed
    ) {}

    /** Lo medido en una visita, de una vez: cinco peticiones sueltas competían con las de la propia app. */
    @PostMapping("/batch")
    public ResponseEntity<Void> recordAll(@RequestBody @Size(min = 1, max = MAX_BATCH) List<@NotNull @Valid VitalBody> bodies) {
        bodies.forEach(this::save);
        return ResponseEntity.noContent().build();
    }

    /** Una sola medida: las versiones anteriores de la app las mandan así. */
    @PostMapping
    public ResponseEntity<Void> record(@Valid @RequestBody VitalBody body) {
        save(body);
        return ResponseEntity.noContent().build();
    }

    private void save(VitalBody body) {
        log.info("web_vital name={} value={} rating={} route={} device={} connection={} installed={}",
            body.name(), Math.round(body.value() * 1000) / 1000.0, body.rating(), body.route(),
            body.device(), body.connection(), body.installed());
        // Solo pantallas conocidas: si no, cualquiera podría llenar la tabla de rutas inventadas.
        metrics.record(body.name(), body.value(), SpaRoutes.screenOf(body.route()).orElse(SpaRoutes.OTHER), body.device());
    }
}
