package com.loopdeck.controller;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ClientErrorsControllerTest {

    private static String logged(ClientErrorsController.ClientError error) {
        Logger logger = (Logger) LoggerFactory.getLogger(ClientErrorsController.class);
        ListAppender<ILoggingEvent> events = new ListAppender<>();
        events.start();
        logger.addAppender(events);
        try {
            new ClientErrorsController().record(error);
            assertEquals(1, events.list.size());
            return events.list.get(0).getFormattedMessage();
        } finally { logger.detachAppender(events); }
    }

    @Test
    void theLineCannotBeForgedAndCarriesNoIdentifiersOrPersonalData() {
        String line = logged(new ClientErrorsController.ClientError("render kind=otro\nclient_error", "Falló\r\nclient_error kind=falso \"x\" "
            + "ana@example.com https://loopdeck.raclos.es/reset-password?token=secreto-corto 9f1c2d3e-0000-4000-8000-123456789abc", "/hub/9f1c2d3e", "0123abc\n", "mobile"));

        assertFalse(line.contains("\n") || line.contains("\r"));
        for (String leaked : new String[] {"ana@", "secreto", "9f1c2d3e"}) assertFalse(line.contains(leaked), line);
        assertTrue(line.startsWith("client_error kind=renderkindotroclient_error route=/hub/:id device=mobile version=0123abc message=\"Falló"), line);
        assertEquals(2, line.chars().filter(c -> c == '"').count());
    }

    @Test
    void invisibleCharactersThatCouldDisguiseTheLineAreRemoved() {
        String line = logged(new ClientErrorsController.ClientError("render", "a\u0085b\u009bc\u202ed\u2066e\u200bf\u2028g", "/", "1", "mobile"));
        assertTrue(line.endsWith("message=\"a b c d e f g\""), line);
    }

    @Test
    void longAndMissingFieldsAreTrimmedOrReplaced() {
        assertTrue(logged(new ClientErrorsController.ClientError(null, "a b ".repeat(5_000), "/inventada", "v".repeat(500), null)).length() < 500);
        assertEquals("client_error kind=- route=other device=- version=- message=\"-\"", logged(new ClientErrorsController.ClientError(null, null, null, null, null)));
    }
}
