package com.loopdeck.controller;

import com.loopdeck.exception.AiUnavailableException;
import com.loopdeck.exception.TooManyRequestsException;
import com.loopdeck.service.AiBudget;
import com.loopdeck.service.AiReports;
import com.loopdeck.service.AiService;
import com.loopdeck.service.AiService.ChatTurn;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;

import java.util.Collections;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.verifyNoInteractions;

class AiControllerTest {
    private final AiService ai = mock(AiService.class);
    private final AiBudget budget = mock(AiBudget.class);
    private final AiController controller = new AiController(ai, budget, mock(AiReports.class));
    private final UsernamePasswordAuthenticationToken user = new UsernamePasswordAuthenticationToken("u1", null, List.of());

    @Test
    void everyUseOfTheAiSpendsItsBudgetBeforeCallingIt() {
        controller.getDefinition(user, "perro");
        controller.chat(user, new AiController.ChatRequest("Hola", null, null));
        controller.massDefine(user, new AiController.MassDefineRequest("perro, gato"));
        InOrder order = inOrder(budget, ai);
        order.verify(budget).spend("u1", AiBudget.DEFINITION);
        order.verify(ai).getDefinition("perro");
        order.verify(budget).spend("u1", AiBudget.CHAT);
        order.verify(ai).getChatResponse("Hola", null, List.of());
        order.verify(budget).spend("u1", AiBudget.MASS_DEFINITIONS);
        order.verify(ai).generateMassDefinitions("perro, gato");
    }

    @Test
    void whatTheAiDidNotAnswerIsGivenBackAndAUselessAnswerIsNot() {
        when(ai.getDefinition("perro")).thenThrow(new AiUnavailableException("saturada", false));
        assertThrows(AiUnavailableException.class, () -> controller.getDefinition(user, "perro"));
        verify(budget).refund("u1", AiBudget.DEFINITION);

        when(ai.getChatResponse("Hola", null, List.of())).thenThrow(new AiUnavailableException("sin texto"));
        assertThrows(AiUnavailableException.class, () -> controller.chat(user, new AiController.ChatRequest("Hola", null, null)));
        verify(budget, never()).refund("u1", AiBudget.CHAT);
    }

    @Test
    void withoutBudgetTheAiIsNotCalled() {
        doThrow(new TooManyRequestsException("agotado")).when(budget).spend(eq("u1"), anyInt());
        assertThrows(TooManyRequestsException.class, () -> controller.getDefinition(user, "perro"));
        assertThrows(TooManyRequestsException.class, () -> controller.chat(user, new AiController.ChatRequest("Hola", null, null)));
        assertThrows(TooManyRequestsException.class, () -> controller.massDefine(user, new AiController.MassDefineRequest("perro")));
        verifyNoInteractions(ai);
    }

    @Test
    void theTutorReceivesTheConversationAndATooLongOneIsRejectedForFree() {
        List<ChatTurn> history = List.of(new ChatTurn(false, "Hazme una pregunta"), new ChatTurn(true, "¿Capital de Francia?"));
        controller.chat(user, new AiController.ChatRequest("París", "Mazo", history));
        verify(ai).getChatResponse("París", "Mazo", history);

        clearInvocations(budget);
        for (List<ChatTurn> invalid : List.of(
            Collections.nCopies(13, new ChatTurn(false, "Hola")),
            List.of(new ChatTurn(true, "x".repeat(16_001))),
            List.of(new ChatTurn(true, " ")),
            Collections.singletonList((ChatTurn) null))) {
            assertThrows(IllegalArgumentException.class,
                () -> controller.chat(user, new AiController.ChatRequest("Hola", null, invalid)));
        }
        verifyNoInteractions(budget);
    }
}
