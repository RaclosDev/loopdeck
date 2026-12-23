package com.loopdeck.controller;

import com.loopdeck.model.Deck;
import com.loopdeck.service.ActivityService;
import com.loopdeck.service.DeckDocumentService;
import com.loopdeck.service.DeckService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/decks")
@RequiredArgsConstructor
public class DeckController {

    private final DeckService deckService;
    private final DeckDocumentService documents;
    private final ActivityService activity;

    public record DocumentInfo(boolean hasDocument) {}

    public record CreateBody(
        @NotBlank @jakarta.validation.constraints.Size(max = 255, message = "El nombre es demasiado largo: como máximo 255 caracteres") String name,
        String description,
        String parentId
    ) {}

    public record UpdateBody(
        @NotBlank @jakarta.validation.constraints.Size(max = 255, message = "El nombre es demasiado largo: como máximo 255 caracteres") String name,
        String description
    ) {}

    @GetMapping
    public ResponseEntity<List<Deck>> list(Authentication auth) {
        return ResponseEntity.ok(deckService.getDecks(auth.getName()));
    }

    @GetMapping("/stats")
    public ResponseEntity<java.util.Map<String, DeckService.DeckStats>> getStats(Authentication auth) {
        return ResponseEntity.ok(deckService.getDeckStats(auth.getName()));
    }

    /** Racha, aciertos y repasos de la última semana. */
    @GetMapping("/activity")
    public ResponseEntity<ActivityService.Activity> activity(Authentication auth) {
        return ResponseEntity.ok(activity.of(auth.getName(), java.time.Instant.now()));
    }

    @PostMapping
    public ResponseEntity<Deck> create(Authentication auth, @Valid @RequestBody CreateBody body,
                                       @RequestHeader(value = "Idempotency-Key", required = false) String requestKey) {
        Deck deck = deckService.createDeck(auth.getName(),
                new DeckService.CreateDeckRequest(body.name(), body.description(), body.parentId()), requestKey);
        return ResponseEntity.ok(deck);
    }

    @PutMapping("/{id}")
    public ResponseEntity<Deck> update(Authentication auth,
                                       @PathVariable String id,
                                       @Valid @RequestBody UpdateBody body) {
        Deck deck = deckService.updateDeck(auth.getName(), id,
                new DeckService.UpdateDeckRequest(body.name(), body.description()));
        return ResponseEntity.ok(deck);
    }

    /** {@code limit} nulo: sin límite. Va aparte de {@code PUT /{id}}, que las versiones abiertas mandan sin este dato. */
    public record NewPerDayBody(Integer limit) {}

    @PutMapping("/{id}/new-per-day")
    public ResponseEntity<Deck> limitNewCards(Authentication auth, @PathVariable String id, @RequestBody NewPerDayBody body) {
        return ResponseEntity.ok(deckService.limitNewCards(auth.getName(), id, body.limit()));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(Authentication auth, @PathVariable String id) {
        deckService.deleteDeck(auth.getName(), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/document")
    public ResponseEntity<DocumentInfo> uploadDocument(Authentication auth,
                                                       @PathVariable String id,
                                                       @RequestParam("file") org.springframework.web.multipart.MultipartFile file) {
        documents.store(auth.getName(), id, file);
        return ResponseEntity.ok(new DocumentInfo(true));
    }

    @GetMapping("/{id}/document")
    public void getDocument(Authentication auth, @PathVariable String id,
                            jakarta.servlet.http.HttpServletResponse response) throws java.io.IOException {
        var file = documents.find(auth.getName(), id).orElse(null);
        if (file == null) {
            response.setStatus(jakarta.servlet.http.HttpServletResponse.SC_NOT_FOUND);
            return;
        }
        response.setHeader(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION,
                org.springframework.http.ContentDisposition.attachment()
                        .filename(file.getFileName(), java.nio.charset.StandardCharsets.UTF_8)
                        .build().toString());
        response.setContentType(file.getContentType() != null ? file.getContentType() : "application/octet-stream");
        response.setContentLengthLong(file.getSize());
        documents.write(id, file, response.getOutputStream());
    }

    @DeleteMapping("/{id}/document")
    public ResponseEntity<Void> deleteDocument(Authentication auth, @PathVariable String id) {
        documents.delete(auth.getName(), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/document/info")
    public ResponseEntity<DocumentInfo> hasDocument(Authentication auth, @PathVariable String id) {
        return ResponseEntity.ok(new DocumentInfo(documents.exists(auth.getName(), id)));
    }
}
