package com.loopdeck.config;

import com.loopdeck.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.tomcat.TomcatWebServer;
import org.springframework.boot.web.server.servlet.context.ServletWebServerApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Con un Tomcat de verdad: las demás pruebas usan uno simulado y no pasan por aquí. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(TestcontainersConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class WarmupIntegrationTest {
    @Autowired ServletWebServerApplicationContext context;
    @Autowired JdbcTemplate jdbc;
    @Autowired Warmup warmup;

    @Test void visitsTheAppAndLeavesOnlyThePublicDoorOpen(CapturedOutput output) {
        var service = ((TomcatWebServer) context.getWebServer()).getTomcat().getService();
        assertEquals(1, service.findConnectors().length);
        assertEquals(context.getWebServer().getPort(), service.findConnectors()[0].getLocalPort());

        warmup.start();

        assertTrue(output.getOut().contains("Servidor estrenado en"), output.getOut());
        assertFalse(output.getOut().contains("No se ha podido estrenar"));
        assertEquals(1, service.findConnectors().length);
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM web_vitals_daily", Integer.class));
    }

    @Test void opensTheDoorAfterwards() {
        assertTrue(warmup.getPhase() < ServletWebServerApplicationContext.START_STOP_LIFECYCLE_PHASE);
    }
}
