package com.loopdeck.config;

import org.apache.catalina.connector.Connector;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.tomcat.TomcatWebServer;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.context.ApplicationContext;
import org.springframework.context.SmartLifecycle;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.Proxy;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;

/**
 * Estrena el servidor antes de abrirlo. Las primeras peticiones cargan cientos de clases y abren la base de datos, y
 * con 0,1 de CPU tardaban varios segundos: les tocaba a quien estuviera usando la app en cada despliegue. El proveedor
 * da el servidor por listo, y retira el anterior, en cuanto se abre el puerto; así que antes se hacen aquí, por una
 * puerta que solo existe dentro de la máquina. Si algo falla, se abre como siempre.
 */
@Component
class Warmup implements SmartLifecycle {
    private static final Logger log = LoggerFactory.getLogger(Warmup.class);
    /** Con la base de datos caída no se espera más: el arranque sigue. */
    static final Duration LIMIT = Duration.ofSeconds(20);
    /** Una cuenta que no existe: se consulta de verdad y no hay nada que leer ni que cambiar. */
    private static final String NOBODY = "nadie";

    private final ApplicationContext context;
    private final JwtEncoder jwt;
    private volatile boolean running;

    Warmup(ApplicationContext context, JwtEncoder jwt) {
        this.context = context;
        this.jwt = jwt;
    }

    /** Antes que el puerto público, que se abre en {@link WebServerApplicationContext#START_STOP_LIFECYCLE_PHASE}. */
    @Override
    public int getPhase() {
        return 0;
    }

    @Override
    public void start() {
        running = true;
        if (!(context instanceof WebServerApplicationContext web) || !(web.getWebServer() instanceof TomcatWebServer server)) return;
        long started = System.nanoTime();
        var service = server.getTomcat().getService();
        var door = new Connector();
        door.setPort(0);
        door.setProperty("address", InetAddress.getLoopbackAddress().getHostAddress());
        try {
            service.addConnector(door);
            visit(door.getLocalPort(), started + LIMIT.toNanos());
            log.info("Servidor estrenado en {} ms", (System.nanoTime() - started) / 1_000_000);
        } catch (IOException | RuntimeException e) {
            log.warn("No se ha podido estrenar el servidor antes de abrirlo: {}", e.toString());
        } finally {
            // Tomcat, al quitarla, la para; con ella parada no queda ningún puerto abierto.
            service.removeConnector(door);
        }
    }

    private void visit(int port, long deadline) throws IOException {
        Instant now = Instant.now();
        String token = jwt.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(),
            JwtClaimsSet.builder().subject(NOBODY).issuedAt(now).expiresAt(now.plus(LIMIT)).build())).getTokenValue();
        // Lo que pide la app al abrirse. Las medidas van vacías: se leen y se rechazan, sin apuntar ninguna.
        for (String path : new String[] {"/", "/api/version", "/api/auth/config", "/api/decks", "/api/decks/stats", "/api/vitals/batch"}) {
            int left = (int) ((deadline - System.nanoTime()) / 1_000_000);
            if (left <= 0) return;
            var url = URI.create("http://" + InetAddress.getLoopbackAddress().getHostAddress() + ":" + port + path).toURL();
            var visit = (HttpURLConnection) url.openConnection(Proxy.NO_PROXY);
            visit.setConnectTimeout(left);
            visit.setReadTimeout(left);
            if (path.startsWith("/api/decks")) visit.setRequestProperty("Authorization", "Bearer " + token);
            if (path.startsWith("/api/vitals")) {
                visit.setRequestMethod("POST");
                visit.setRequestProperty("Content-Type", "application/json");
                visit.setDoOutput(true);
                try (var body = visit.getOutputStream()) {
                    body.write("[]".getBytes(StandardCharsets.UTF_8));
                }
            }
            visit.getResponseCode();
            visit.disconnect();
        }
    }

    @Override
    public void stop() {
        running = false;
    }

    @Override
    public boolean isRunning() {
        return running;
    }
}
