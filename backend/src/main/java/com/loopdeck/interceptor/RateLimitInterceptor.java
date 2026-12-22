package com.loopdeck.interceptor;

import com.loopdeck.security.ClientIp;
import com.loopdeck.security.SlidingWindowLimiter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.util.UrlPathHelper;

import java.security.Principal;

/**
 * Ventana deslizante de un minuto por visitante y ruta en autenticación, IA y avisos del navegador (métricas y errores).
 * El visitante sale del proxy de confianza ({@link ClientIp}); como quien llama sin proxy, o a través de Cloudflare con
 * un programa propio, puede inventarse esa cabecera, el intermediario por el que llega tiene además su propio cubo,
 * mayor, que pone tope a las falsificaciones sin afectar a quien entra por otro sitio.
 * La ruta se normaliza (decodificada, sin parámetros de ruta ni barras repetidas) para que escribirla
 * de otra forma, como {@code /api/%61uth/login}, no esquive el límite. En IA hay además un tope por
 * usuario, porque la IP es fácil de rotar; el gasto diario lo limita {@code AiBudget}.
 */
@Component
public class RateLimitInterceptor implements HandlerInterceptor {

    static final int MAX_REQUESTS_PER_MINUTE = 60;
    static final int PROXY_HOP_MULTIPLIER = 20;
    /** Un nodo de Cloudflare lo comparten muchos visitantes de verdad. */
    static final int EDGE_MULTIPLIER = 100;
    static final int AI_REQUESTS_PER_USER_PER_MINUTE = 30;
    static final int CLIENT_ERRORS_PER_MINUTE = 20;
    private static final long MINUTE_MS = 60_000;
    private static final long HOUR_MS = 60 * 60_000L;
    /** Recuperar contraseña manda un correo y prueba enlaces: tope por hora y visitante, además del de por minuto. */
    static final int PASSWORD_RESET_REQUESTS_PER_HOUR = 10;
    static final int PASSWORD_RESET_CONFIRMS_PER_HOUR = 20;
    static final String PASSWORD_RESET_REQUEST_PATH = "/api/auth/password-reset/request";
    static final String PASSWORD_RESET_CONFIRM_PATH = "/api/auth/password-reset/confirm";

    private final SlidingWindowLimiter perMinute = new SlidingWindowLimiter(MINUTE_MS);
    private final SlidingWindowLimiter perHour = new SlidingWindowLimiter(HOUR_MS);
    private final ClientIp clientIp;

    public RateLimitInterceptor(ClientIp clientIp) {
        this.clientIp = clientIp;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        String path = normalizedPath(request);
        boolean auth = isUnder(path, "/api/auth");
        boolean ai = isUnder(path, "/api/ai");
        // Las métricas y los errores del navegador llegan sin sesión: sin tope, cualquiera podría llenar el registro.
        boolean vitals = isUnder(path, "/api/vitals");
        boolean clientErrors = isUnder(path, "/api/client-errors");
        if (!auth && !ai && !vitals && !clientErrors) {
            return true;
        }

        long now = System.currentTimeMillis();
        ClientIp.Caller caller = clientIp.identify(request);
        int perVisitor = clientErrors ? CLIENT_ERRORS_PER_MINUTE : MAX_REQUESTS_PER_MINUTE;
        boolean allowed = withinLimit(perMinute, caller, path, perVisitor, now);
        if (allowed && auth) {
            allowed = passwordResetAllowed(path, caller, now);
        }
        if (allowed && ai) {
            Principal user = request.getUserPrincipal();
            if (user != null && user.getName() != null) {
                allowed = perMinute.tryAcquire("ai-user:" + user.getName(), AI_REQUESTS_PER_USER_PER_MINUTE, now);
            }
        }
        if (!allowed) {
            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding("UTF-8");
            response.getWriter().write("{\"error\": \"Demasiadas peticiones. Inténtalo de nuevo en un minuto\"}");
        }
        return allowed;
    }

    private boolean passwordResetAllowed(String path, ClientIp.Caller caller, long now) {
        int limit;
        if (PASSWORD_RESET_REQUEST_PATH.equals(path)) {
            limit = PASSWORD_RESET_REQUESTS_PER_HOUR;
        } else if (PASSWORD_RESET_CONFIRM_PATH.equals(path)) {
            limit = PASSWORD_RESET_CONFIRMS_PER_HOUR;
        } else {
            return true;
        }
        return withinLimit(perHour, caller, path, limit, now);
    }

    private static boolean withinLimit(SlidingWindowLimiter window, ClientIp.Caller caller, String path, int limit, long now) {
        if (!window.tryAcquire(caller.key() + ":" + path, limit, now)) return false;
        return caller.via() == null || window.tryAcquire("hop:" + caller.via() + ":" + path,
            limit * (caller.edge() ? EDGE_MULTIPLIER : PROXY_HOP_MULTIPLIER), now);
    }

    /** Ruta tal como la enruta Spring: decodificada, sin ;parámetros y con las barras repetidas colapsadas. */
    static String normalizedPath(HttpServletRequest request) {
        String path = UrlPathHelper.defaultInstance.getLookupPathForRequest(request);
        return path.replaceAll("/{2,}", "/");
    }

    private static boolean isUnder(String path, String prefix) {
        return path.equals(prefix) || path.startsWith(prefix + "/");
    }
}
