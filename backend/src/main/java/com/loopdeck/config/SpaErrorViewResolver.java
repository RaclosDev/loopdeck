package com.loopdeck.config;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.webmvc.autoconfigure.error.ErrorViewResolver;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.ModelAndView;

import java.util.Collections;
import java.util.Map;

/**
 * Si se produce un error 404 en una ruta que no es de la API ni un archivo estático con extensión,
 * enseña la app (/index.html), que lleva a la portada, sin dejar de responder 404: un 200 haría creer a los
 * buscadores que cualquier dirección inventada existe.
 */
@Component
public class SpaErrorViewResolver implements ErrorViewResolver {

    @Override
    public ModelAndView resolveErrorView(HttpServletRequest request, HttpStatus status, Map<String, Object> model) {
        if (status == HttpStatus.NOT_FOUND) {
            String path = (String) model.get("path");
            if (path == null) {
                path = request.getRequestURI();
            }
            if (path != null && !path.startsWith("/api") && !path.matches(".*\\.[a-zA-Z0-9]+$")) {
                return new ModelAndView("forward:/index.html", Collections.emptyMap(), HttpStatus.NOT_FOUND);
            }
        }
        return null;
    }
}
