package com.loopdeck.config;

import com.loopdeck.TestcontainersConfiguration;
import com.loopdeck.service.AccountService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** La aplicación entera, con su seguridad real: páginas, sesión y contratos con la interfaz. */
@SpringBootTest(properties = "app.version=0123abc")
@Import(TestcontainersConfiguration.class)
class HttpContractIntegrationTest {
    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired WebApplicationContext context;
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder encoder;
    @Autowired org.springframework.security.oauth2.jwt.JwtEncoder jwt;
    @MockitoSpyBean AccountService accounts;
    MockMvc mvc;
    String user, token;

    @BeforeEach void setUp() {
        DefaultMockMvcBuilder builder = MockMvcBuilders.webAppContextSetup(context);
        context.getBeansOfType(jakarta.servlet.Filter.class).values().forEach(builder::addFilters);
        mvc = builder.build();
        user = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(id,email,name,password_hash) VALUES (?,?,?,?)", user, user + "@example.invalid", "Contrato", encoder.encode("clave-buena"));
        var now = java.time.Instant.now();
        token = jwt.encode(org.springframework.security.oauth2.jwt.JwtEncoderParameters.from(
            org.springframework.security.oauth2.jwt.JwsHeader.with(org.springframework.security.oauth2.jose.jws.MacAlgorithm.HS256).build(),
            org.springframework.security.oauth2.jwt.JwtClaimsSet.builder().subject(user).issuedAt(now).expiresAt(now.plusSeconds(900)).build())).getTokenValue();
    }
    @AfterEach void clean() { jdbc.update("DELETE FROM users WHERE id = ?", user); }

    private MockHttpServletRequestBuilder signed(MockHttpServletRequestBuilder request) { return request.header("Authorization", "Bearer " + token); }
    private JsonNode json(MockHttpServletRequestBuilder request, String body, int expected) throws Exception {
        var response = mvc.perform(signed(request).contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().is(expected)).andReturn().getResponse();
        return JSON.readTree(response.getContentAsString(StandardCharsets.UTF_8));
    }

    @Test void theScreensOfTheAppAnswerOkAndInventedAddressesNotFoundWithTheAppInside() throws Exception {
        for (String path : new String[] {"/login", "/hub/9f1c", "/hub/9f1c/quiz", "/study/9f1c", "/add/", "/demo", "/demo/hub/3/tutor", "/recuperar"}) {
            mvc.perform(get(path).accept(MediaType.TEXT_HTML)).andExpect(status().isOk()).andExpect(content().string(containsString("id=\"root\"")));
        }
        for (String path : new String[] {"/no-existe", "/hub/9f1c/otra", "/wp-admin/setup"}) {
            mvc.perform(get(path).accept(MediaType.TEXT_HTML)).andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.TEXT_HTML)).andExpect(content().string(containsString("id=\"root\"")));
        }
        mvc.perform(get("/assets/index-antiguo.js")).andExpect(status().isNotFound()).andExpect(content().string(not(containsString("root"))));
        mvc.perform(get("/no-existe.png").accept(MediaType.TEXT_HTML)).andExpect(status().isNotFound()).andExpect(content().string(not(containsString("root"))));
        mvc.perform(signed(get("/api/no-existe")).accept(MediaType.TEXT_HTML, MediaType.ALL)).andExpect(status().isNotFound()).andExpect(jsonPath("$.error").exists());
    }

    @Test void thePublicPagesDeclareTheirOwnAddressAndTitle() throws Exception {
        String privacy = mvc.perform(get("/privacidad")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        for (String expected : new String[] {"rel=\"canonical\" href=\"https://loopdeck.raclos.es/privacidad\"",
                "og:url\" content=\"https://loopdeck.raclos.es/privacidad\"", "<title>Política de privacidad · LoopDeck</title>"}) {
            assertEquals(true, privacy.contains(expected), expected);
        }
        assertEquals(3, privacy.split("content=\"Qué datos guarda LoopDeck", -1).length - 1, "descripción, og y twitter");
        assertEquals(2, privacy.split("content=\"Política de privacidad · LoopDeck\"", -1).length - 1, "og y twitter");
        assertEquals(true, privacy.contains("<h1>Política de privacidad</h1>"));
        assertFalse(privacy.contains("portada\"") || privacy.contains("Deja de empollar"), privacy);
        for (String page : new String[] {"/", "/privacidad", "/login"})
            mvc.perform(get(page).header("Accept-Language", "en-US")).andExpect(header().string("Content-Language", org.hamcrest.Matchers.anyOf(org.hamcrest.Matchers.nullValue(), org.hamcrest.Matchers.is("es"))));
        mvc.perform(get("/condiciones")).andExpect(content().string(containsString("https://loopdeck.raclos.es/condiciones\"")));
        mvc.perform(get("/login")).andExpect(content().string(containsString("rel=\"canonical\" href=\"https://loopdeck.raclos.es/\"")));
    }

    @Test void aNullCharacterIsABadRequestAndNotAConflict() throws Exception {
        String deck = json(post("/api/decks"), "{\"name\":\"Nulo\"}", 200).get("id").asString();
        json(post("/api/notes"), "{\"deckId\":\"" + deck + "\",\"fieldsJson\":\"{\\\"front\\\":\\\"a\\\\u0000\\\",\\\"back\\\":\\\"b\\\"}\"}", 400);
        json(post("/api/notes"), "{\"deckId\":\"" + deck + "\",\"tags\":\"a\\u0000\",\"fieldsJson\":\"{\\\"front\\\":\\\"a\\\",\\\"back\\\":\\\"b\\\"}\"}", 400);
        json(get("/api/decks/" + deck + "/notes/page").param("search", "\0"), "", 400);
    }

    @Test void theTimeZoneOfTheAccountIsSavedAndExported() throws Exception {
        json(put("/api/users/me/time-zone"), "{\"timeZone\":\"Marte/Olimpo\"}", 400);
        // Solo la primera vez cambia algo: la app la manda cada vez que se abre.
        for (boolean changed : new boolean[] {true, false})
            assertEquals(changed, json(put("/api/users/me/time-zone"), "{\"timeZone\":\"America/Mexico_City\"}", 200).get("changed").asBoolean());
        assertEquals("America/Mexico_City", json(get("/api/users/me/export"), "", 200).get("account").get("timeZone").asString());
    }

    @Test void theVersionIsTheDeployedCommit() throws Exception {
        mvc.perform(get("/api/version")).andExpect(status().isOk()).andExpect(jsonPath("$.version").value("0123abc"));
    }

    @Test void theStudyNotesOfADeckComeInChunksWithTheirTotal() throws Exception {
        String deck = json(post("/api/decks"), "{\"name\":\"Mazo\"}", 200).get("id").asString();
        json(post("/api/notes"), "{\"deckId\":\"" + deck + "\",\"noteType\":\"basic\",\"fieldsJson\":\"{\\\"front\\\":\\\"f\\\",\\\"back\\\":\\\"b\\\"}\"}", 200);
        String path = "/api/decks/" + deck + "/study-notes";
        for (String query : new String[] {"", "?offset=0&seed=abc", "?offset=0&order=oldest"}) {
            mvc.perform(signed(get(path + query))).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.next").value(org.hamcrest.Matchers.nullValue())).andExpect(jsonPath("$.notes[0].length()").value(4))
                .andExpect(jsonPath("$.notes[0].id").isString()).andExpect(jsonPath("$.notes[0].noteType").value("basic"))
                .andExpect(jsonPath("$.notes[0].fieldsJson").isString()).andExpect(jsonPath("$.notes[0].tags").value(""));
        }
        for (String query : new String[] {"?offset=-1", "?offset=x", "?order=otro"}) mvc.perform(signed(get(path + query))).andExpect(status().isBadRequest());
        mvc.perform(signed(get("/api/decks/ajeno/study-notes"))).andExpect(status().isBadRequest());
        mvc.perform(get(path)).andExpect(status().isUnauthorized());
    }

    @Test void creatingTwiceWithTheSameKeyReturnsTheSameResource() throws Exception {
        String key = UUID.randomUUID().toString();
        String deck = null, note = null;
        for (int i = 0; i < 2; i++) {
            String id = json(post("/api/decks").header("Idempotency-Key", key), "{\"name\":\"Mazo\",\"description\":\"\"}", 200).get("id").asString();
            assertEquals(deck == null ? id : deck, id);
            deck = id;
        }
        String noteKey = UUID.randomUUID().toString();
        for (int i = 0; i < 2; i++) {
            String id = json(post("/api/notes").header("Idempotency-Key", noteKey),
                "{\"deckId\":\"" + deck + "\",\"noteType\":\"basic\",\"fieldsJson\":\"{\\\"front\\\":\\\"f\\\",\\\"back\\\":\\\"b\\\"}\"}", 200).get("id").asString();
            assertEquals(note == null ? id : note, id);
            note = id;
        }
        String templateKey = UUID.randomUUID().toString();
        String template = json(post("/api/templates/import?type=capitals-oceania").header("Idempotency-Key", templateKey), "", 200).get("id").asString();
        assertEquals(template, json(post("/api/templates/import?type=capitals-oceania").header("Idempotency-Key", templateKey), "", 200).get("id").asString());
        json(post("/api/decks").header("Idempotency-Key", "x"), "{\"name\":\"Mazo\"}", 400);

        String card = jdbc.queryForObject("SELECT id FROM cards WHERE note_id = ?", String.class, note);
        JsonNode reviewed = json(post("/api/cards/" + card + "/review"), "{\"rating\":4,\"timeTakenMs\":10,\"reviewedAt\":\"2020-01-01T00:00:00Z\"}", 200);
        assertEquals(4, reviewed.get("intervals").size());
        json(post("/api/cards/" + card + "/review"), "{\"rating\":3,\"timeTakenMs\":10,\"reviewedAt\":\"ayer\"}", 400);
    }

    @Test void theAccountIsOnlyDeletedWithItsPassword() throws Exception {
        json(delete("/api/users/me"), "", 403);
        json(delete("/api/users/me"), "{\"password\":\"mala\"}", 403);
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM users WHERE id = ?", Integer.class, user));
        mvc.perform(signed(delete("/api/users/me")).contentType(MediaType.APPLICATION_JSON).content("{\"password\":\"clave-buena\"}")).andExpect(status().isNoContent());
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM users WHERE id = ?", Integer.class, user));
    }

    @Test void theExportIncludesDocumentsAndPasskeysAndLeavesNoTemporaryFile() throws Exception {
        String deck = json(post("/api/decks"), "{\"name\":\"Mazo\"}", 200).get("id").asString();
        byte[] file = {1, 2, 3, (byte) 200};
        jdbc.update("INSERT INTO deck_documents(deck_id,file_data,file_name,content_type) VALUES (?,?,'a.pdf','application/pdf')", deck, file);
        jdbc.update("INSERT INTO passkeys(user_id,credential_id,user_handle,public_key_cose,name) VALUES (?,?,?,?,'Mi móvil')", user, user.getBytes(), new byte[] {1}, new byte[] {9});

        var response = mvc.perform(signed(get("/api/users/me/export"))).andExpect(status().isOk())
            .andExpect(header().exists("Content-Length")).andReturn().getResponse();
        JsonNode export = JSON.readTree(response.getContentAsByteArray());
        assertArrayEquals(file, export.get("documents").get(0).get("data").binaryValue());
        assertEquals("Mi móvil", export.get("passkeys").get(0).get("name").asString());
        assertFalse(export.get("passkeys").get(0).has("credentialId"));
    }

    @Test void anExportThatFailsHalfwayIsAnErrorAndNotAFileThatLooksComplete() throws Exception {
        doAnswer(call -> {
            call.<OutputStream>getArgument(1).write("{\"decks\":[".getBytes(StandardCharsets.UTF_8));
            throw new org.springframework.dao.DataAccessResourceFailureException("conexión cortada");
        }).when(accounts).exportTo(eq(user), any());
        mvc.perform(signed(get("/api/users/me/export"))).andExpect(status().isServiceUnavailable())
            .andExpect(header().doesNotExist("Content-Disposition")).andExpect(content().string(not(containsString("decks"))));
        try (var left = Files.list(Path.of(System.getProperty("java.io.tmpdir")))) {
            assertEquals(0, left.filter(path -> path.getFileName().toString().startsWith("loopdeck-datos")).count());
        }
    }

    @Test void aRejectedNameOrAMissingCardSaysWhatIsWrong() throws Exception {
        String longName = "{\"name\":\"" + "x".repeat(300) + "\"}";
        assertEquals("El nombre es demasiado largo: como máximo 255 caracteres", json(post("/api/decks"), longName, 400).get("error").asString());
        assertEquals("Revisa los campos de la solicitud", json(post("/api/decks"), "{\"name\":\"\"}", 400).get("error").asString());
        assertEquals("Esa tarjeta ya no existe", json(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/notes/borrada"), "{\"fieldsJson\":\"{}\"}", 404).get("error").asString());
        assertEquals("Ese mazo ya no existe", json(get("/api/decks/borrado/study/batch"), "", 400).get("error").asString());
    }

    @Test void anAiAnswerCanBeReportedAndIsPartOfTheExport() throws Exception {
        String longAnswer = "{\"message\":\"" + "x".repeat(8001) + "\"}";
        mvc.perform(signed(post("/api/ai/reports")).contentType(MediaType.APPLICATION_JSON).content("{\"message\":\"Respuesta\",\"reason\":\"Es falsa\"}")).andExpect(status().isNoContent());
        for (String bad : new String[] {"{}", "{\"message\":\" \"}", longAnswer}) json(post("/api/ai/reports"), bad, 400);
        JsonNode export = JSON.readTree(mvc.perform(signed(get("/api/users/me/export"))).andReturn().getResponse().getContentAsByteArray());
        assertEquals("Respuesta", export.get("aiReports").get(0).get("message").asString());
    }

    /** Las hermanas de ayer vuelven con la primera petición del día de su cuenta. */
    @Test void theFirstRequestOfTheDayBringsBackTheBuriedSiblings() throws Exception {
        String deck = json(post("/api/decks"), "{\"name\":\"Mazo\"}", 200).get("id").asString();
        String note = json(post("/api/notes"), "{\"deckId\":\"" + deck + "\",\"noteType\":\"basic\",\"fieldsJson\":\"{\\\"front\\\":\\\"f\\\",\\\"back\\\":\\\"b\\\"}\"}", 200).get("id").asString();
        for (String path : new String[] {"/api/decks/" + deck + "/study/batch", "/api/decks/stats"}) {
            jdbc.update("UPDATE cards SET buried = true, buried_at = now() - interval '3 days' WHERE note_id = ?", note);
            // Como un servidor recién arrancado.
            org.springframework.test.util.ReflectionTestUtils.setField(context.getBean(com.loopdeck.service.SiblingBurying.class), "returnedUntil", new java.util.concurrent.ConcurrentHashMap<>());
            mvc.perform(signed(get(path))).andExpect(status().isOk());
            assertEquals(false, jdbc.queryForObject("SELECT buried FROM cards WHERE note_id = ?", Boolean.class, note), path);
        }
        assertEquals(1, json(get("/api/decks/" + deck + "/study/batch"), "", 200).get("items").size());
    }

    @Test void browserErrorsAreAcceptedWithoutSessionAndLimitedPerVisitor() throws Exception {
        String body = "{\"kind\":\"render\",\"message\":\"" + "x ".repeat(5_000) + "\",\"route\":\"/hub/9f1c\",\"version\":\"0123abc\",\"device\":\"mobile\",\"otro\":1}";
        for (int i = 0; i < 20; i++) {
            mvc.perform(post("/api/client-errors").header("X-Forwarded-For", "198.51.100.70").contentType(MediaType.APPLICATION_JSON).content(i % 2 == 0 ? body : "{}"))
                .andExpect(status().isNoContent());
        }
        mvc.perform(post("/api/client-errors").header("X-Forwarded-For", "198.51.100.70").contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isTooManyRequests());
        mvc.perform(post("/api/client-errors").header("X-Forwarded-For", "198.51.100.71").contentType(MediaType.APPLICATION_JSON)
            .content("{\"message\":\"" + "x".repeat(70_000) + "\"}")).andExpect(status().is(413));
    }

    @Test void theUnusedImageSearchEndpointIsGone() throws Exception {
        mvc.perform(signed(get("/api/ai/image?word=perro"))).andExpect(status().isNotFound());
    }

    @Test void noConnectionIsHeldOutsideTheTransactions() {
        assertFalse(context.getEnvironment().getProperty("spring.jpa.open-in-view", Boolean.class, true));
        assertEquals(0, context.getBeansOfType(org.springframework.orm.jpa.support.OpenEntityManagerInViewInterceptor.class).size());
    }
}
