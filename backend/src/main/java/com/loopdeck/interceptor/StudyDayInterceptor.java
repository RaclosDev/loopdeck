package com.loopdeck.interceptor;

import com.loopdeck.service.SiblingBurying;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.time.Instant;

/**
 * Antes de la primera consulta de estudio de cada cuenta en su día devuelve sus tarjetas hermanas enterradas. Va fuera
 * de la transacción de la petición y, una vez hecho, el resto del día solo compara una fecha en memoria.
 */
@Component
public class StudyDayInterceptor implements HandlerInterceptor {
    private static final Logger log = LoggerFactory.getLogger(StudyDayInterceptor.class);

    private final SiblingBurying siblings;

    public StudyDayInterceptor(SiblingBurying siblings) {
        this.siblings = siblings;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (request.getUserPrincipal() == null) return true;
        String user = request.getUserPrincipal().getName();
        Instant now = Instant.now();
        if (siblings.needsCatchUp(user, now)) {
            try {
                siblings.catchUp(user, now);
            } catch (RuntimeException e) {
                // No impide estudiar: la siguiente petición lo vuelve a intentar.
                log.warn("No se pudieron devolver las tarjetas enterradas: {}", e.getClass().getSimpleName());
            }
        }
        return true;
    }
}
