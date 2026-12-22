package com.loopdeck.interceptor;

import com.loopdeck.exception.TooManyRequestsException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.concurrent.CompletableFuture;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ContentMemoryTest {
    private static final long MB = 1024 * 1024;
    private final ContentMemory memory = new ContentMemory();

    @AfterEach void clean() { RequestContextHolder.resetRequestAttributes(); }

    @Test void neitherOneAccountNorAllTogetherPassTheirLimit() {
        assertTrue(memory.take("a", ContentMemory.BYTES_PER_ACCOUNT, 0));
        assertFalse(memory.take("a", 1, 0));
        assertTrue(memory.take("b", ContentMemory.BYTES_PER_ACCOUNT, 0));
        assertTrue(memory.take("c", ContentMemory.BYTES_PER_ACCOUNT, 0));
        assertFalse(memory.take("d", 1, 0));
        memory.release("b", ContentMemory.BYTES_PER_ACCOUNT);
        assertTrue(memory.take("d", MB, 0));
    }

    @Test void somethingBiggerThanTheLimitGoesInAloneAndTheNextOneWaitsForIt() {
        assertTrue(memory.take("a", 2 * ContentMemory.TOTAL_BYTES, 0));
        assertFalse(memory.take("b", 1, 0));
        var waiting = CompletableFuture.supplyAsync(() -> memory.take("b", 1, 10_000));
        memory.release("a", 2 * ContentMemory.TOTAL_BYTES);
        assertTrue(waiting.join());
    }

    @Test void whatARequestReservesIsFreedWhenItEndsAndSmallContentIsNotCounted() {
        var request = new ServletRequestAttributes(new MockHttpServletRequest());
        RequestContextHolder.setRequestAttributes(request);
        memory.reserve("a", ContentMemory.IGNORED_BYTES);
        memory.reserve("a", ContentMemory.BYTES_PER_ACCOUNT);
        assertFalse(memory.take("a", 1, 0));
        request.requestCompleted();
        assertTrue(memory.take("a", ContentMemory.BYTES_PER_ACCOUNT, 0));
        assertTrue(memory.take("b", ContentMemory.TOTAL_BYTES - ContentMemory.BYTES_PER_ACCOUNT, 0));
    }

    @Test void anImportReservesItsBodyBeforeItIsRead() {
        var request = new MockHttpServletRequest("POST", "/api/decks/d/import");
        request.setUserPrincipal(() -> "a");
        request.setContent(new byte[300_000]);
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
        assertTrue(memory.preHandle(request, new MockHttpServletResponse(), new Object()));
        assertFalse(memory.take("a", ContentMemory.BYTES_PER_ACCOUNT, 0));

        Thread.currentThread().interrupt(); // Para no esperar: sin sitio, no se admite.
        assertThrows(TooManyRequestsException.class, () -> memory.reserve("a", ContentMemory.BYTES_PER_ACCOUNT));
        assertTrue(Thread.interrupted());
    }
}
