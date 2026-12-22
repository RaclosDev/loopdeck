package com.loopdeck.interceptor;

import com.loopdeck.exception.TooManyRequestsException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/**
 * Reparte la memoria que ocupa el contenido de las notas entre las peticiones que lo tienen cargado a la vez. Cada
 * respuesta tiene su propio tope, pero muchas juntas agotarían los 512 MB del servidor y lo tumbarían para todos.
 * Quien no cabe espera un poco y, si sigue sin haber sitio, recibe un 429. Hay un tope por cuenta para que una sola
 * no deje sin sitio a las demás. Lo pequeño, casi todo, ni cuenta ni espera.
 *
 * <p>Se reserva sin tener abierta una transacción: esperar con una conexión a la base ocupada pararía al resto. Se
 * suelta sola cuando la petición termina de responderse.
 */
@Component
public class ContentMemory implements HandlerInterceptor {
    private static final int MB = 1024 * 1024;
    /** Contenido a la vez. En memoria ocupa unas tres veces más: los bytes de la base y el texto a dos bytes por letra. */
    static final long TOTAL_BYTES = 24L * MB;
    static final long BYTES_PER_ACCOUNT = 8L * MB;
    static final int IGNORED_BYTES = 128 * 1024;
    private static final long READ_WAIT_MS = 5_000;
    /** Una importación puede llevar 16 MB y la app manda sus lotes de uno en uno: compensa esperar más. */
    private static final long IMPORT_WAIT_MS = 20_000;
    private static final long UNKNOWN_IMPORT_BYTES = 16L * MB;

    private final Map<String, Long> byAccount = new HashMap<>();
    private long used;

    /** Reserva sitio para {@code bytes} de contenido hasta que acabe la petición en curso, o lanza 429. */
    public void reserve(String account, long bytes) {
        reserve(account, bytes, READ_WAIT_MS);
    }

    /** Las importaciones traen el contenido en el cuerpo: se reserva antes de leerlo. */
    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (!"POST".equals(request.getMethod()) || request.getUserPrincipal() == null) return true;
        long declared = request.getContentLengthLong();
        reserve(request.getUserPrincipal().getName(), declared < 0 ? UNKNOWN_IMPORT_BYTES : declared, IMPORT_WAIT_MS);
        return true;
    }

    private void reserve(String account, long bytes, long waitMs) {
        RequestAttributes request = RequestContextHolder.getRequestAttributes();
        if (bytes <= IGNORED_BYTES || request == null) return;
        if (!take(account, bytes, waitMs)) {
            throw new TooManyRequestsException("El servidor está ocupado. Inténtalo de nuevo en unos segundos");
        }
        request.registerDestructionCallback("content-memory-" + UUID.randomUUID(), () -> release(account, bytes),
            RequestAttributes.SCOPE_REQUEST);
    }

    synchronized boolean take(String account, long bytes, long waitMs) {
        long deadline = System.nanoTime() + waitMs * 1_000_000;
        while (!fits(used, bytes, TOTAL_BYTES) || !fits(byAccount.getOrDefault(account, 0L), bytes, BYTES_PER_ACCOUNT)) {
            long left = (deadline - System.nanoTime()) / 1_000_000;
            if (left <= 0) return false;
            try {
                wait(left);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return false;
            }
        }
        used += bytes;
        byAccount.merge(account, bytes, Long::sum);
        return true;
    }

    /** Algo mayor que el propio tope entra cuando no hay nada más. */
    private static boolean fits(long current, long bytes, long limit) {
        return current == 0 || current + bytes <= limit;
    }

    synchronized void release(String account, long bytes) {
        used -= bytes;
        byAccount.computeIfPresent(account, (key, current) -> current == bytes ? null : current - bytes);
        notifyAll();
    }
}
