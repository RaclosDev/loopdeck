package com.loopdeck.controller;

import com.loopdeck.exception.GlobalExceptionHandler;
import org.junit.jupiter.api.Test;
import org.springframework.web.bind.annotation.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class SafeErrorsTest {
    @RestController static class TestEndpoints {
        @GetMapping("/invalid") String invalid() { throw new IllegalArgumentException("private-database-detail"); }
        @GetMapping("/number") int number(@RequestParam int page) { return page; }
        record Input(@jakarta.validation.constraints.NotBlank String name) {}
        @GetMapping("/missing") String missing() throws Exception { throw new org.springframework.web.servlet.resource.NoResourceFoundException(org.springframework.http.HttpMethod.GET, "/missing.png", "missing.png"); }
        @GetMapping("/locked") String locked() { throw new org.springframework.dao.CannotAcquireLockException("lock timeout on relation cards"); }
        @GetMapping("/deadlock") String deadlock() { throw new jakarta.persistence.PessimisticLockException("deadlock detected"); }
        @GetMapping("/no-connection") String noConnection() { throw new org.springframework.transaction.CannotCreateTransactionException("db-host-privado"); }
        @GetMapping("/gone") String gone() throws Exception { throw new org.apache.catalina.connector.ClientAbortException(new java.io.IOException("Broken pipe")); }
        @GetMapping("/broken") String broken() { throw new IllegalStateException("private-database-detail"); }
        @GetMapping("/stale") String stale() { throw new org.springframework.dao.OptimisticLockingFailureException("version"); }
        @GetMapping("/duplicate") String duplicate() { throw new org.springframework.dao.DuplicateKeyException("uq_cards"); }
        @GetMapping(value = "/only-get", produces = "application/json") String onlyGet() { return "{}"; }
        @PostMapping("/body") String body(@jakarta.validation.Valid @RequestBody Input input) { return input.name(); }
    }
    @Test void inputFailuresAreBadRequestsWithoutInternalDetails() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(new TestEndpoints()).setControllerAdvice(new GlobalExceptionHandler()).build();
        mvc.perform(get("/invalid")).andExpect(status().isBadRequest()).andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("private-"))));
        mvc.perform(get("/number").param("page", "wrong")).andExpect(status().isBadRequest());
        mvc.perform(post("/body").contentType("application/json").content("{")).andExpect(status().isBadRequest());
        mvc.perform(post("/body").contentType("application/json").content("{\"name\":\"\"}")).andExpect(status().isBadRequest());
        mvc.perform(get("/missing")).andExpect(status().isNotFound());
    }

    @Test void methodMediaTypeAndLockErrorsKeepTheirStatusAndStaySafe() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(new TestEndpoints()).setControllerAdvice(new GlobalExceptionHandler()).build();
        mvc.perform(delete("/number")).andExpect(status().isMethodNotAllowed()).andExpect(header().exists("Allow"));
        mvc.perform(post("/body").contentType("text/plain").content("x")).andExpect(status().isUnsupportedMediaType());
        mvc.perform(get("/only-get").accept("text/html")).andExpect(status().isNotAcceptable());
        mvc.perform(get("/locked")).andExpect(status().isServiceUnavailable()).andExpect(header().exists("Retry-After"))
            .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("relation"))));
    }

    @Test void aClosedConnectionIsNotAServerFailureButARealOneIs() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(new TestEndpoints()).setControllerAdvice(new GlobalExceptionHandler()).build();
        mvc.perform(get("/gone")).andExpect(status().isOk()).andExpect(content().string(""));
        mvc.perform(get("/broken")).andExpect(status().isInternalServerError());
    }

    @Test void onlyRealConflictsAreConflictsAndPassingFailuresAskToRetry() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(new TestEndpoints()).setControllerAdvice(new GlobalExceptionHandler()).build();
        for (String path : new String[] {"/deadlock", "/no-connection"}) {
            mvc.perform(get(path)).andExpect(status().isServiceUnavailable())
                .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("privado"))));
        }
        for (String path : new String[] {"/stale", "/duplicate"}) mvc.perform(get(path)).andExpect(status().isConflict());
    }
}
