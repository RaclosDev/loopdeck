package com.loopdeck.config;

import com.loopdeck.interceptor.ContentMemory;
import com.loopdeck.interceptor.RateLimitInterceptor;
import com.loopdeck.interceptor.StudyDayInterceptor;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;
import org.springframework.web.servlet.resource.TransformedResource;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.TimeUnit;

@Configuration
public class WebConfig implements WebMvcConfigurer {

    /** La app: el mismo index.html para todas sus pantallas. */
    public static final Resource INDEX = new ClassPathResource("static/index.html");

    /** Pantallas públicas con contenido propio, que los buscadores deben ver con su dirección y su título. */
    private record PublicPage(String heading, String description) {}
    private static final Map<String, PublicPage> PUBLIC_PAGES = Map.of(
        "/privacidad", new PublicPage("Política de privacidad",
            "Qué datos guarda LoopDeck, para qué los usa, con quién los comparte y cómo descargarlos o borrar tu cuenta."),
        "/condiciones", new PublicPage("Condiciones de uso",
            "Condiciones de uso de LoopDeck, la app gratuita de tarjetas de estudio con repetición espaciada."));

    private final RateLimitInterceptor rateLimitInterceptor;
    private final StudyDayInterceptor studyDayInterceptor;
    private final ContentMemory contentMemory;

    public WebConfig(RateLimitInterceptor rateLimitInterceptor, StudyDayInterceptor studyDayInterceptor, ContentMemory contentMemory) {
        this.contentMemory = contentMemory;
        this.rateLimitInterceptor = rateLimitInterceptor;
        this.studyDayInterceptor = studyDayInterceptor;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(rateLimitInterceptor)
                .addPathPatterns("/api/auth/**", "/api/ai/**", "/api/vitals", "/api/vitals/batch", "/api/client-errors");
        registry.addInterceptor(studyDayInterceptor)
                .addPathPatterns("/api/decks/**", "/api/study/**", "/api/cards/**");
        registry.addInterceptor(contentMemory).addPathPatterns("/api/decks/*/import");
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        // Los ficheros de /assets llevan hash en el nombre: se guardan un año.
        registry.addResourceHandler("/assets/**")
                .addResourceLocations("classpath:/static/assets/")
                .setCacheControl(CacheControl.maxAge(365, TimeUnit.DAYS).cachePublic().immutable());

        // index.html, sw.js y el manifiesto se revalidan siempre para que la PWA vea cada despliegue.
        registry.addResourceHandler("/**")
                .addResourceLocations("classpath:/static/")
                .setCacheControl(CacheControl.noCache())
                .resourceChain(true)
                .addResolver(new PathResourceResolver() {
                    @Override
                    protected Resource getResource(String resourcePath, Resource location) throws IOException {
                        Resource requestedResource = location.createRelative(resourcePath);
                        if (requestedResource.exists() && requestedResource.isReadable()) {
                            return requestedResource;
                        }
                        // Lo que no es ni un archivo ni una pantalla de la app acaba en 404 (GlobalExceptionHandler).
                        String screen = SpaRoutes.screenOf("/" + resourcePath).orElse(null);
                        return screen == null || !INDEX.exists() ? null : pageFor(screen);
                    }
                });
    }

    private static Resource pageFor(String screen) throws IOException {
        PublicPage page = PUBLIC_PAGES.get(screen);
        if (page == null) return INDEX;
        String title = page.heading() + " · LoopDeck";
        String html = INDEX.getContentAsString(StandardCharsets.UTF_8)
                .replaceFirst("(<link rel=\"canonical\" href=\"https://[^/\"]+)/\"", "$1" + screen + "\"")
                .replaceFirst("(<meta property=\"og:url\" content=\"https://[^/\"]+)/\"", "$1" + screen + "\"")
                .replaceFirst("(<meta property=\"og:title\" content=\")[^\"]*\"", "$1" + title + "\"")
                .replaceFirst("(<meta name=\"twitter:title\" content=\")[^\"]*\"", "$1" + title + "\"")
                .replaceAll("(<meta\\s+(?:name=\"(?:twitter:)?description\"|property=\"og:description\")\\s+content=\")[^\"]*\"",
                    "$1" + page.description() + "\"")
                // Sin JavaScript, el resumen de esta página y no el de la portada.
                .replaceFirst("(?s)(<main class=\"no-js\">).*?(</main>)", "$1<h1>" + page.heading() + "</h1><p>" + page.description()
                    + "</p><p><strong>Para leer el texto completo, activa JavaScript y recarga la página.</strong></p>"
                    + "<p><a href=\"/\">Ir a la portada de LoopDeck</a></p>$2")
                .replaceFirst("<title>[^<]*</title>", "<title>" + title + "</title>");
        return new TransformedResource(INDEX, html.getBytes(StandardCharsets.UTF_8));
    }
}
