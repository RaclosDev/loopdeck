package com.loopdeck.config;

import com.loopdeck.TestcontainersConfiguration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * Quién puede llamar a cada ruta de la API. Las rutas salen de los controladores, no de una lista escrita aquí: una
 * nueva sin sesión, o una con identificador que nadie haya probado con otra cuenta, hace fallar estas pruebas.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class ApiAccessIntegrationTest {
    /** Lo único que responde sin sesión, además de {@code /api/auth/**}. */
    private static final List<String> PUBLIC = List.of("GET /api/version", "POST /api/vitals", "POST /api/vitals/batch", "POST /api/client-errors");
    private static final String FIELDS = "\"{\\\"front\\\":\\\"f\\\",\\\"back\\\":\\\"b\\\"}\"";

    /** Una petición válida para cada ruta que lleva un identificador. {@code REVIEW} es el último repaso de la tarjeta. */
    private static final Map<String, String> VALID_BODIES = new TreeMap<>(Map.ofEntries(
        Map.entry("PUT /api/decks/{id}", "{\"name\":\"Otro\"}"),
        Map.entry("PUT /api/decks/{id}/new-per-day", "{\"limit\":10}"),
        Map.entry("DELETE /api/decks/{id}", ""),
        Map.entry("GET /api/decks/{id}/document", ""),
        Map.entry("GET /api/decks/{id}/document/info", ""),
        Map.entry("POST /api/decks/{id}/document", "archivo"),
        Map.entry("DELETE /api/decks/{id}/document", ""),
        Map.entry("GET /api/decks/{deckId}/notes", ""),
        Map.entry("GET /api/decks/{deckId}/notes/page", ""),
        Map.entry("GET /api/decks/{deckId}/notes/tags", ""),
        Map.entry("GET /api/decks/{deckId}/study-notes", ""),
        Map.entry("GET /api/decks/{deckId}/card-states", ""),
        Map.entry("GET /api/decks/{deckId}/study", ""),
        Map.entry("GET /api/decks/{deckId}/study/batch", ""),
        Map.entry("POST /api/decks/{deckId}/import", "[{\"noteType\":\"basic\",\"fieldsJson\":" + FIELDS + "}]"),
        Map.entry("PUT /api/notes/{noteId}", "{\"fieldsJson\":" + FIELDS + "}"),
        Map.entry("DELETE /api/notes/{noteId}", ""),
        Map.entry("POST /api/cards/{cardId}/review", "{\"rating\":3,\"timeTakenMs\":10}"),
        Map.entry("POST /api/cards/{cardId}/restore", "{\"reviewId\":\"REVIEW\"}"),
        Map.entry("DELETE /api/users/me/passkeys/{id}", "")));

    @Autowired WebApplicationContext context;
    @Autowired JdbcTemplate jdbc;
    @Autowired JwtEncoder jwt;
    @Autowired com.loopdeck.service.AccountService accounts;
    MockMvc mvc;
    final List<String> users = new ArrayList<>();

    private record Owned(String user, String deck, String note, String card, String review, String passkey) {}

    @BeforeEach void setUp() {
        DefaultMockMvcBuilder builder = MockMvcBuilders.webAppContextSetup(context);
        context.getBeansOfType(jakarta.servlet.Filter.class).values().forEach(builder::addFilters);
        mvc = builder.build();
    }
    @AfterEach void clean() { users.forEach(user -> jdbc.update("DELETE FROM users WHERE id = ?", user)); }

    private TreeSet<String> routes() {
        var routes = new TreeSet<String>();
        context.getBean("requestMappingHandlerMapping", RequestMappingHandlerMapping.class).getHandlerMethods().keySet().forEach(info ->
            info.getPatternValues().stream().filter(path -> path.startsWith("/api")).forEach(path -> {
                assertTrue(!info.getMethodsCondition().getMethods().isEmpty(), path + " admite cualquier método");
                info.getMethodsCondition().getMethods().forEach(method -> routes.add(method + " " + path));
            }));
        assertTrue(routes.size() > 30, routes.toString());
        return routes;
    }

    @Test void everyRouteNeedsASessionExceptTheKnownPublicOnes() throws Exception {
        for (String route : routes()) {
            if (route.contains(" /api/auth/") || PUBLIC.contains(route)) continue;
            String[] parts = route.split(" ");
            int status = mvc.perform(request(HttpMethod.valueOf(parts[0]), parts[1].replaceAll("\\{\\w+}", "1")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{}")).andReturn().getResponse().getStatus();
            assertEquals(401, status, route);
        }
    }

    @Test void nobodyCanReadOrChangeSomethingOfAnotherAccountByItsIdentifier() throws Exception {
        var withIdentifier = new TreeSet<>(routes());
        withIdentifier.removeIf(route -> !route.contains("{"));
        assertEquals(VALID_BODIES.keySet(), withIdentifier, "cada ruta con identificador tiene que probarse aquí");

        String stranger = user();
        var wrong = new ArrayList<String>();
        for (String route : withIdentifier) {
            Owned owned = owned();
            String before = contents(owned.user());
            var refused = call(route, owned, stranger);
            if (refused.getStatus() < 400 || refused.getStatus() >= 500) wrong.add(route + " responde " + refused.getStatus() + " a otra cuenta");
            if (!before.equals(contents(owned.user()))) {
                wrong.add(route + " cambia datos de otra cuenta");
                continue;
            }
            // La misma petición vale para su dueño: lo de antes no se rechazó por otro motivo.
            var accepted = call(route, owned, owned.user());
            if (accepted.getStatus() >= 300) wrong.add(route + " responde " + accepted.getStatus() + " a su dueño: " + accepted.getContentAsString());
        }
        assertEquals(List.of(), wrong);
    }

    @Test void nobodyCanPointToTheDeckOfAnotherAccountFromTheBody() throws Exception {
        String stranger = user();
        Owned owned = owned();
        String before = contents(owned.user());
        for (var attempt : Map.of(
                "/api/notes", "{\"deckId\":\"" + owned.deck() + "\",\"noteType\":\"basic\",\"fieldsJson\":" + FIELDS + "}",
                "/api/decks", "{\"name\":\"Hijo\",\"parentId\":\"" + owned.deck() + "\"}",
                "/api/study/prepare", "{\"deckIds\":[\"" + owned.deck() + "\"],\"order\":\"new_first\"}").entrySet()) {
            for (String who : List.of(stranger, owned.user())) {
                int status = perform(request(HttpMethod.POST, attempt.getKey()).contentType(MediaType.APPLICATION_JSON).content(attempt.getValue()), who).getStatus();
                assertEquals(who.equals(stranger) ? 400 : 200, status, attempt.getKey());
                if (who.equals(stranger)) assertEquals(before, contents(owned.user()), attempt.getKey());
            }
            before = contents(owned.user());
        }
    }

    @Test void theOtherDevicesOfADeletedAccountAreLeftOutAtOnce() throws Exception {
        String deleted = user(), other = user();
        assertEquals(200, perform(request(HttpMethod.GET, "/api/decks"), deleted).getStatus());
        accounts.delete(deleted);
        assertEquals(401, perform(request(HttpMethod.GET, "/api/decks"), deleted).getStatus());
        assertEquals(200, perform(request(HttpMethod.GET, "/api/decks"), other).getStatus());
    }

    private MockHttpServletResponse call(String route, Owned owned, String as) throws Exception {
        String[] parts = route.split(" ");
        String path = parts[1].replace("/passkeys/{id}", "/passkeys/" + owned.passkey()).replace("{id}", owned.deck())
            .replace("{deckId}", owned.deck()).replace("{noteId}", owned.note()).replace("{cardId}", owned.card());
        String body = VALID_BODIES.get(route).replace("REVIEW", owned.review());
        if (body.equals("archivo")) return perform(multipart(path).file(new MockMultipartFile("file", "a.pdf", "application/pdf", new byte[] {9})), as);
        return perform(request(HttpMethod.valueOf(parts[0]), path).contentType(MediaType.APPLICATION_JSON).content(body), as);
    }

    private MockHttpServletResponse perform(AbstractMockHttpServletRequestBuilder<?> request, String as) throws Exception {
        Instant now = Instant.now();
        String token = jwt.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(),
            JwtClaimsSet.builder().subject(as).issuedAt(now).expiresAt(now.plusSeconds(900)).build())).getTokenValue();
        return mvc.perform(request.header("Authorization", "Bearer " + token)).andReturn().getResponse();
    }

    private String user() {
        String id = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO users(id,email,name) VALUES (?,?,?)", id, id + "@example.invalid", "Acceso");
        users.add(id);
        return id;
    }

    private Owned owned() throws Exception {
        String user = user(), deck = UUID.randomUUID().toString(), note = UUID.randomUUID().toString(), card = UUID.randomUUID().toString(), review = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO decks(id,user_id,name) VALUES (?,?,'Mazo')", deck, user);
        jdbc.update("INSERT INTO notes(id,user_id,deck_id,note_type,fields_json,tags) VALUES (?,?,?,'basic','{\"front\":\"a\",\"back\":\"b\"}','bio')", note, user, deck);
        jdbc.update("INSERT INTO cards(id,note_id,deck_id,card_ordinal,state,due) VALUES (?,?,?,0,'new',now())", card, note, deck);
        jdbc.update("INSERT INTO deck_documents(deck_id,file_data,file_name,content_type) VALUES (?,?,'a.pdf','application/pdf')", deck, new byte[] {1, 2});
        jdbc.update("INSERT INTO passkeys(user_id,credential_id,user_handle,public_key_cose,name) VALUES (?,?,?,?,'Llave')", user, user.getBytes(), new byte[] {1}, new byte[] {9});
        String passkey = jdbc.queryForObject("SELECT id::text FROM passkeys WHERE user_id = ?", String.class, user);
        // Un repaso de verdad, para que haya algo que deshacer.
        var reviewed = perform(request(HttpMethod.POST, "/api/cards/" + card + "/review").contentType(MediaType.APPLICATION_JSON)
            .content("{\"rating\":3,\"timeTakenMs\":10,\"requestId\":\"" + review + "\"}"), user);
        assertEquals(200, reviewed.getStatus(), reviewed.getContentAsString());
        return new Owned(user, deck, note, card, review, passkey);
    }

    /** Todo lo que tiene la cuenta, para saber si algo ha cambiado. */
    private String contents(String user) {
        var all = new StringBuilder();
        for (String query : List.of("SELECT t::text FROM decks t WHERE user_id = ? ORDER BY id", "SELECT t::text FROM notes t WHERE user_id = ? ORDER BY id",
                "SELECT c::text FROM cards c JOIN decks d ON d.id = c.deck_id WHERE d.user_id = ? ORDER BY c.id",
                "SELECT r::text FROM reviews r JOIN cards c ON c.id = r.card_id JOIN decks d ON d.id = c.deck_id WHERE d.user_id = ? ORDER BY r.id",
                "SELECT f::text FROM deck_documents f JOIN decks d ON d.id = f.deck_id WHERE d.user_id = ? ORDER BY f.deck_id",
                "SELECT p::text FROM passkeys p WHERE user_id = ? ORDER BY id")) {
            all.append(jdbc.queryForList(query, String.class, user)).append('\n');
        }
        return all.toString();
    }
}
