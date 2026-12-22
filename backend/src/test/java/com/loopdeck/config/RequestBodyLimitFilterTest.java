package com.loopdeck.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class RequestBodyLimitFilterTest {

    /** Un cuerpo enviado por trozos: no declara lo que mide. */
    private static MockHttpServletRequest chunked(String path, int bytes) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", path) {
            @Override public long getContentLengthLong() { return -1; }
            @Override public int getContentLength() { return -1; }
        };
        request.setContentType("application/json");
        request.setContent(new byte[bytes]);
        return request;
    }

    private static int read(MockHttpServletRequest request) throws Exception {
        AtomicInteger read = new AtomicInteger();
        new RequestBodyLimitFilter().doFilter(request, new MockHttpServletResponse(),
            (wrapped, response) -> read.set(wrapped.getInputStream().readAllBytes().length));
        return read.get();
    }

    @Test
    void aBodyWithoutADeclaredLengthIsCutAtTheLimit() throws Exception {
        assertEquals(RequestBodyLimitFilter.MAX_BODY_BYTES, read(chunked("/api/notes", RequestBodyLimitFilter.MAX_BODY_BYTES)));
        for (String path : new String[] {"/api/notes", "/api/ai/chat"})
            assertThrows(RequestBodyLimitFilter.BodyTooLargeException.class, () -> read(chunked(path, RequestBodyLimitFilter.MAX_BODY_BYTES + 1)));
        assertThrows(RequestBodyLimitFilter.BodyTooLargeException.class,
            () -> read(chunked("/api/client-errors", RequestBodyLimitFilter.MAX_REPORT_BYTES + 1)));
        assertEquals(RequestBodyLimitFilter.MAX_BODY_BYTES + 1, read(chunked("/api/decks/d/import", RequestBodyLimitFilter.MAX_BODY_BYTES + 1)));
    }
}
