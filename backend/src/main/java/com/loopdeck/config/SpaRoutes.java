package com.loopdeck.config;

import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Pantallas de la app de una sola página, las mismas de {@code frontend/src/App.tsx}. Las que no estén aquí
 * responden 404 (con la app dentro, así que quien llegue ve la portada). La demo tiene todas bajo {@code /demo}.
 */
public final class SpaRoutes {
    /** Ruta con la que se agrupa lo que no es una pantalla conocida. */
    public static final String OTHER = "other";

    private static final List<String> SCREENS = List.of(
        "/", "/login", "/registro", "/recuperar", "/reset-password", "/privacidad", "/condiciones",
        "/hub", "/hub/:id", "/hub/:id/guide", "/hub/:id/explore", "/hub/:id/quiz", "/hub/:id/chunked", "/hub/:id/tutor",
        "/study/:id", "/add", "/add/:id", "/stats", "/browser", "/settings", "/templates");

    private record Screen(String route, Pattern pattern) {
        static Screen of(String route) {
            return new Screen(route, Pattern.compile(route.replace(":id", "[^/]+")));
        }
    }

    private static final List<Screen> ALL = Stream.concat(SCREENS.stream(),
            SCREENS.stream().map(route -> route.equals("/") ? "/demo" : "/demo" + route)).map(Screen::of).toList();

    private SpaRoutes() {}

    /** Pantalla de una ruta, con {@code :id} en lugar de los identificadores; vacío si no es de la app. */
    public static Optional<String> screenOf(String path) {
        String clean = path.length() > 1 && path.endsWith("/") ? path.substring(0, path.length() - 1) : path;
        return ALL.stream().filter(screen -> screen.pattern().matcher(clean).matches()).map(Screen::route).findFirst();
    }
}
