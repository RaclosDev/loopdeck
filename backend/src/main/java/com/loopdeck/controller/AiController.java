package com.loopdeck.controller;

import com.loopdeck.exception.AiUnavailableException;
import com.loopdeck.service.AiBudget;
import com.loopdeck.service.AiReports;
import com.loopdeck.service.AiService;
import com.loopdeck.service.AiService.ChatTurn;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.function.Supplier;


@RestController
@RequestMapping("/api/ai")
public class AiController {

    /** Los mismos topes que aplica la web (tutorContext.ts). */
    private static final int MAX_HISTORY_TURNS = 12;
    private static final int MAX_HISTORY_LENGTH = 16_000;

    private final AiService aiService;
    private final AiBudget budget;
    private final AiReports reports;

    public AiController(AiService aiService, AiBudget budget, AiReports reports) {
        this.aiService = aiService;
        this.budget = budget;
        this.reports = reports;
    }

    public record DefinitionResponse(String definition) {}

    /** {@code history}: lo ya hablado, de lo más antiguo a lo más nuevo; sin él, el tutor no recuerda su propia pregunta. */
    public record ChatRequest(String prompt, String context, List<ChatTurn> history) {}

    public record ChatResponse(String response) {}

    public record MassDefineRequest(String words) {}

    @GetMapping("/definition")
    public ResponseEntity<DefinitionResponse> getDefinition(Authentication auth, @RequestParam String word) {
        if (word == null || word.trim().isEmpty() || word.length() > 50) {
            throw new IllegalArgumentException("Palabra inválida o demasiado larga");
        }
        return ResponseEntity.ok(new DefinitionResponse(spending(auth, AiBudget.DEFINITION, () -> aiService.getDefinition(word))));
    }

    @PostMapping("/chat")
    public ResponseEntity<ChatResponse> chat(Authentication auth, @RequestBody ChatRequest payload) {
        String prompt = payload.prompt();
        String context = payload.context();
        
        if (prompt == null || prompt.trim().isEmpty() || prompt.length() > 2000) {
            throw new IllegalArgumentException("El prompt es inválido o excede los 2000 caracteres");
        }
        if (context != null && context.length() > 50000) {
            throw new IllegalArgumentException("El contexto excede el límite permitido");
        }

        List<ChatTurn> history = payload.history() == null ? List.of() : payload.history();
        if (history.size() > MAX_HISTORY_TURNS || history.stream().anyMatch(turn -> turn == null || turn.text() == null || turn.text().isBlank())
            || history.stream().mapToInt(turn -> turn.text().length()).sum() > MAX_HISTORY_LENGTH) {
            throw new IllegalArgumentException("La conversación es inválida o demasiado larga");
        }

        return ResponseEntity.ok(new ChatResponse(spending(auth, AiBudget.CHAT, () -> aiService.getChatResponse(prompt, context, history))));
    }

    @PostMapping("/mass-define")
    public ResponseEntity<String> massDefine(Authentication auth, @RequestBody MassDefineRequest payload) {
        String words = payload.words();
        if (words == null || words.trim().isEmpty() || words.length() > 5000) {
            throw new IllegalArgumentException("La lista de palabras es inválida o excede los 5000 caracteres");
        }
        return ResponseEntity.ok(spending(auth, AiBudget.MASS_DEFINITIONS, () -> aiService.generateMassDefinitions(words)));
    }

    /** Se gasta antes de llamar, para que varias a la vez no pasen del tope, y se devuelve si Gemini no llegó a atenderla. */
    private String spending(Authentication auth, int units, Supplier<String> call) {
        budget.spend(auth.getName(), units);
        try {
            return call.get();
        } catch (AiUnavailableException e) {
            if (!e.isCharged()) budget.refund(auth.getName(), units);
            throw e;
        }
    }

    /** {@code message} es la respuesta denunciada; {@code reason}, lo que quiera añadir quien la denuncia. */
    public record ReportRequest(
        @NotBlank @Size(max = 8000, message = "La respuesta es demasiado larga para denunciarla entera") String message,
        @Size(max = 500, message = "El motivo es demasiado largo: como máximo 500 caracteres") String reason
    ) {}

    @PostMapping("/reports")
    public ResponseEntity<Void> report(Authentication auth, @Valid @RequestBody ReportRequest body) {
        reports.report(auth.getName(), body.message(), body.reason());
        return ResponseEntity.noContent().build();
    }
}
