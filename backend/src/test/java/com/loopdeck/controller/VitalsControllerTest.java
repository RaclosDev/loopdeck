package com.loopdeck.controller;

import com.loopdeck.config.SecurityConfig;
import com.loopdeck.config.WebConfig;
import com.loopdeck.interceptor.RateLimitInterceptor;
import com.loopdeck.security.ClientIp;
import com.loopdeck.security.TrustedOrigins;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Contrato de las métricas de carga, con la seguridad y el límite de peticiones reales. */
@WebMvcTest(VitalsController.class)
@MockitoBean(types = com.loopdeck.service.SiblingBurying.class)
@Import({SecurityConfig.class, WebConfig.class, RateLimitInterceptor.class, ClientIp.class, TrustedOrigins.class})
class VitalsControllerTest {

    private static final String VALID = """
        {"name":"LCP","value":1834.5,"rating":"good","route":"/hub/:id","device":"mobile","connection":"4g","installed":true}""";

    /** El tope por minuto y visitante, el mismo que en el resto de rutas limitadas. */
    private static final int PER_MINUTE = 60;

    @Autowired MockMvc mvc;
    @MockitoBean com.loopdeck.service.VitalMetrics metrics;

    private ResultActions send(String ip, String body) throws Exception {
        return mvc.perform(post("/api/vitals").contentType(MediaType.APPLICATION_JSON)
            .header("X-Forwarded-For", ip).content(body));
    }

    @Test
    void acceptsAMeasureWithoutSessionOrCsrfToken() throws Exception {
        send("198.51.100.20", VALID).andExpect(status().isNoContent());
        org.mockito.Mockito.verify(metrics).record("LCP", 1834.5, "/hub/:id", "mobile");
    }

    @Test
    void anInventedRouteIsCountedTogetherWithTheRestSoItCannotFillTheTable() throws Exception {
        send("198.51.100.24", VALID.replace("/hub/:id", "/inventada/abc")).andExpect(status().isNoContent());
        org.mockito.Mockito.verify(metrics).record("LCP", 1834.5, "other", "mobile");
    }

    @Test
    void rejectsAnythingOutsideTheClosedListsSoNothingForeignReachesTheLog() throws Exception {
        send("198.51.100.21", VALID.replace("LCP", "LCP\\nfalso=1")).andExpect(status().isBadRequest());
        send("198.51.100.21", VALID.replace("/hub/:id", "/hub/9f1c?token=abc")).andExpect(status().isBadRequest());
        send("198.51.100.21", VALID.replace("1834.5", "-1")).andExpect(status().isBadRequest());
        send("198.51.100.21", VALID.replace("\"4g\"", "\"5g rapido\"")).andExpect(status().isBadRequest());
        send("198.51.100.21", "{}").andExpect(status().isBadRequest());
    }

    @Test
    void isLimitedPerVisitor() throws Exception {
        for (int i = 0; i < PER_MINUTE; i++) {
            send("198.51.100.22", VALID).andExpect(status().isNoContent());
        }
        send("198.51.100.22", VALID).andExpect(status().isTooManyRequests());
        send("198.51.100.23", VALID).andExpect(status().isNoContent());
    }

    private ResultActions sendAll(String ip, String body) throws Exception {
        return mvc.perform(post("/api/vitals/batch").contentType(MediaType.APPLICATION_JSON)
            .header("X-Forwarded-For", ip).content(body));
    }

    @Test
    void acceptsAWholeVisitAtOnceWithTheSameRules() throws Exception {
        sendAll("198.51.100.30", "[" + VALID + "," + VALID.replace("LCP", "CLS") + "]").andExpect(status().isNoContent());
        org.mockito.Mockito.verify(metrics).record("LCP", 1834.5, "/hub/:id", "mobile");
        org.mockito.Mockito.verify(metrics).record("CLS", 1834.5, "/hub/:id", "mobile");
        org.mockito.Mockito.clearInvocations(metrics);

        sendAll("198.51.100.30", "[" + VALID + "," + VALID.replace("LCP", "LCP\\nfalso=1") + "]").andExpect(status().isBadRequest());
        sendAll("198.51.100.30", "[]").andExpect(status().isBadRequest());
        sendAll("198.51.100.30", "[null]").andExpect(status().isBadRequest());
        sendAll("198.51.100.30", "[" + (VALID + ",").repeat(20) + VALID + "]").andExpect(status().isBadRequest());
        org.mockito.Mockito.verifyNoInteractions(metrics);
    }
}
