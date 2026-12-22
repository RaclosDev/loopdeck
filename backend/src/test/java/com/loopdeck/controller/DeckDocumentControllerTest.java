package com.loopdeck.controller;

import com.loopdeck.exception.GlobalExceptionHandler;
import com.loopdeck.model.DeckDocument;
import com.loopdeck.model.DeckDocumentInfo;
import com.loopdeck.repository.DeckDocumentRepository;
import com.loopdeck.service.DeckDocumentService;
import com.loopdeck.service.DeckService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.util.List;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class DeckDocumentControllerTest {
    private final DeckService decks = mock(DeckService.class);
    private final DeckDocumentRepository documents = mock(DeckDocumentRepository.class);
    private final UsernamePasswordAuthenticationToken user = new UsernamePasswordAuthenticationToken("owner", null, List.of());
    private MockMvc mvc;

    @BeforeEach void setUp() {
        DeckController controller = new DeckController(decks, new DeckDocumentService(decks, documents, new org.springframework.transaction.support.TransactionTemplate(mock(org.springframework.transaction.PlatformTransactionManager.class))), mock(com.loopdeck.service.ActivityService.class));
        mvc = MockMvcBuilders.standaloneSetup(controller).setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    @Test void uploadsDocumentAndReturnsTheContractUsedByTheApp() throws Exception {
        var file = new MockMultipartFile("file", "apuntes.DOCX", "text/html", new byte[]{80,75,3,4});
        mvc.perform(multipart("/api/decks/deck/document").file(file).principal(user))
            .andExpect(status().isOk()).andExpect(jsonPath("$.hasDocument").value(true));
        var saved = ArgumentCaptor.forClass(DeckDocument.class);
        verify(documents).save(saved.capture());
        assertEquals("apuntes.DOCX", saved.getValue().getFileName());
        assertEquals("application/vnd.openxmlformats-officedocument.wordprocessingml.document", saved.getValue().getContentType());
        verify(decks).verifyOwnership("owner", "deck");
    }

    @Test void aDocumentThatExceedsTheAccountQuotaIsRejectedWithoutStoringIt() throws Exception {
        when(documents.sumBytesByUserExcludingDeck("owner", "deck")).thenReturn(100L * 1024 * 1024 - 2);
        var file = new MockMultipartFile("file", "apuntes.pdf", "application/pdf", new byte[]{1, 2, 3});
        mvc.perform(multipart("/api/decks/deck/document").file(file).principal(user)).andExpect(status().isConflict());
        verify(documents, never()).save(any());
    }

    @Test void sanitizesControlCharactersAndPathsWithoutBreakingUnicode() throws Exception {
        var file = new MockMultipartFile("file", "C:\\carpeta\\apuntes\r\n\"á.docx", "application/octet-stream", new byte[]{80,75,3,4});
        mvc.perform(multipart("/api/decks/deck/document").file(file).principal(user)).andExpect(status().isOk());
        var saved = ArgumentCaptor.forClass(DeckDocument.class);
        verify(documents).save(saved.capture());
        assertFalse(saved.getValue().getFileName().matches("(?s).*[\\r\\n\"\\\\/].*"));
        assertTrue(saved.getValue().getFileName().endsWith("á.docx"));
    }

    @Test void rejectedUploadsDoNotReachStorage() throws Exception {
        mvc.perform(multipart("/api/decks/deck/document").file(new MockMultipartFile("file", "bad.exe", "application/octet-stream", new byte[]{1})).principal(user))
            .andExpect(status().isBadRequest());
        mvc.perform(multipart("/api/decks/deck/document").file(new MockMultipartFile("file", "empty.docx", "application/octet-stream", new byte[0])).principal(user))
            .andExpect(status().isBadRequest());
        verifyNoInteractions(documents);
    }

    @Test void downloadRetainsBytesAndUsesAnAttachment() throws Exception {
        when(documents.findInfo("deck")).thenReturn(Optional.of(info("apuntes.docx", 3)));
        when(documents.readChunk(eq("deck"), eq("v1"), eq(1), anyInt())).thenReturn(new byte[]{1, 2, 3});
        mvc.perform(get("/api/decks/deck/document").principal(user)).andExpect(status().isOk())
            .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.startsWith("attachment;")))
            .andExpect(header().longValue("Content-Length", 3))
            .andExpect(content().bytes(new byte[]{1,2,3}));
    }

    @Test void aFileOverTheLimitIsRejectedEvenIfItReachesTheService() throws Exception {
        var file = new MockMultipartFile("file", "a.pdf", "application/pdf", new byte[] {1}) {
            @Override public long getSize() { return 15L * 1024 * 1024 + 1; }
        };
        mvc.perform(multipart("/api/decks/deck/document").file(file).principal(user)).andExpect(status().is(413));
        verifyNoInteractions(documents);
    }

    @Test void aDeckWithoutADocumentIsNotFound() throws Exception {
        when(documents.findInfo("deck")).thenReturn(Optional.empty());
        mvc.perform(get("/api/decks/deck/document").principal(user)).andExpect(status().isNotFound());
    }

    @Test void onlySomeUploadsAreHeldInMemoryAtATimeAndTheRestWait() throws Exception {
        var service = new DeckDocumentService(decks, documents, new org.springframework.transaction.support.TransactionTemplate(mock(org.springframework.transaction.PlatformTransactionManager.class)));
        var inside = new java.util.concurrent.atomic.AtomicInteger();
        var peak = new java.util.concurrent.atomic.AtomicInteger();
        when(documents.save(any())).thenAnswer(call -> {
            peak.accumulateAndGet(inside.incrementAndGet(), Math::max);
            Thread.sleep(30);
            inside.decrementAndGet();
            return call.getArgument(0);
        });
        try (var pool = java.util.concurrent.Executors.newFixedThreadPool(8)) {
            var uploads = java.util.stream.IntStream.range(0, 8).mapToObj(i -> pool.submit(() ->
                service.store("owner", "deck" + i, new MockMultipartFile("file", "a.pdf", "application/pdf", new byte[]{1})))).toList();
            for (var upload : uploads) upload.get();
        }
        assertEquals(DeckDocumentService.MAX_SIMULTANEOUS_UPLOADS, peak.get());
        verify(documents, times(8)).save(any());
    }

    private static DeckDocumentInfo info(String name, long size) {
        return new DeckDocumentInfo() {
            @Override public String getFileName() { return name; }
            @Override public String getContentType() { return "application/octet-stream"; }
            @Override public long getSize() { return size; }
            @Override public String getVersion() { return "v1"; }
        };
    }
}
