package com.loopdeck.controller;

import com.loopdeck.service.AiBudget;
import com.loopdeck.service.AiService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;


@RestController
@RequestMapping("/api/ai")
public class AiController {

    private final AiService aiService;
    private final AiBudget budget;

    public AiController(AiService aiService, AiBudget budget) {
        this.aiService = aiService;
        this.budget = budget;
    }

    public record DefinitionResponse(String definition) {}

    public record ChatRequest(String prompt, String context) {}

    public record ChatResponse(String response) {}

    public record MassDefineRequest(String words) {}

    @GetMapping("/definition")
    public ResponseEntity<DefinitionResponse> getDefinition(Authentication auth, @RequestParam String word) {
        if (word == null || word.trim().isEmpty() || word.length() > 50) {
            throw new IllegalArgumentException("Palabra inválida o demasiado larga");
        }
        budget.spend(auth.getName(), AiBudget.DEFINITION);
        return ResponseEntity.ok(new DefinitionResponse(aiService.getDefinition(word)));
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

        budget.spend(auth.getName(), AiBudget.CHAT);
        return ResponseEntity.ok(new ChatResponse(aiService.getChatResponse(prompt, context)));
    }

    @PostMapping("/mass-define")
    public ResponseEntity<String> massDefine(Authentication auth, @RequestBody MassDefineRequest payload) {
        String words = payload.words();
        if (words == null || words.trim().isEmpty() || words.length() > 5000) {
            throw new IllegalArgumentException("La lista de palabras es inválida o excede los 5000 caracteres");
        }
        budget.spend(auth.getName(), AiBudget.MASS_DEFINITIONS);
        String jsonArray = aiService.generateMassDefinitions(words);
        return ResponseEntity.ok(jsonArray);
    }
}
