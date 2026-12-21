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
 * Antes de la primera consulta de estudio de cada día devuelve las tarjetas hermanas enterradas, por si la tarea
 * de las 4:00 no corrió (servidor dormido, reinicio o despliegue a esa hora). Va fuera de la transacción de la
 * petición y, una vez hecho, el resto del día solo compara una fecha en memoria.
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
        Instant now = Instant.now();
        if (siblings.needsCatchUp(now)) {
            try {
                siblings.catchUp(now);
            } catch (RuntimeException e) {
                // No impide estudiar: la siguiente petición lo vuelve a intentar.
                log.warn("No se pudieron devolver las tarjetas enterradas: {}", e.getClass().getSimpleName());
            }
        }
        return true;
    }
}
