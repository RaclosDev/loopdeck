package com.loopdeck.security;

import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletRequestWrapper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.web.util.matcher.IpAddressMatcher;
import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.HexFormat;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * IP del cliente para limitar peticiones. El primer valor de X-Forwarded-For lo elige el cliente,
 * así que solo cuenta el salto que añadió el último proxy de confianza (uno por defecto).
 *
 * <p>Si ese salto es de la red de Cloudflare, que va delante del proveedor, o de una red interna, no es el visitante
 * sino otro intermediario: se retrocede hasta el primero que no lo sea. Si no, todos los que entran por el mismo
 * nodo de Cloudflare compartirían límite. No abre la puerta a inventarse la IP: cada proxy añade a la derecha la
 * dirección real de quien le llama, así que lo que escriba el visitante queda siempre a la izquierda de la suya.
 */
@Component
public class ClientIp {

    private static final Pattern IP_LIKE = Pattern.compile("^[0-9a-fA-F:.]{2,45}$");

    /** Rangos publicados en https://www.cloudflare.com/ips/. Si faltara alguno, solo se agrupa como antes. */
    private static final List<IpAddressMatcher> CLOUDFLARE = matchers(
        "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18",
        "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
        "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
        "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32", "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32");
    private static final List<IpAddressMatcher> INTERNAL = matchers(
        "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8", "100.64.0.0/10", "fc00::/7", "::1/128");

    /**
     * Quién llama. {@code key} agrupa cada red IPv6 /64, que es lo que un proveedor da a una sola casa: por dirección,
     * bastaría cambiar de una a otra para no tener límite. {@code via} es el intermediario público por el que llega, si
     * no es él mismo; {@code edge} dice si ese intermediario es Cloudflare. La red interna del proveedor no cuenta como
     * intermediario: la comparten todos, y un tope para ella dejaría que un solo visitante los bloqueara a todos.
     */
    public record Caller(String key, String via, boolean edge) {}

    private final int trustedProxyHops;

    public ClientIp(@Value("${rate-limit.trusted-proxy-hops:1}") int trustedProxyHops) {
        this.trustedProxyHops = Math.max(0, trustedProxyHops);
    }

    public Caller identify(HttpServletRequest request) {
        String visitor = resolve(request);
        String via = nearestPublicHop(unwrap(request));
        return new Caller(group(visitor), via == null || via.equals(visitor) ? null : group(via), via != null && in(CLOUDFLARE, via));
    }

    /** La conexión, si viene de internet; si es de la red interna, quien llamó al proxy de confianza. */
    private String nearestPublicHop(HttpServletRequest raw) {
        String remote = raw.getRemoteAddr();
        if (remote == null || !in(INTERNAL, remote)) return remote;
        List<String> hops = forwardedHops(raw);
        for (int index = hops.size() - 1; trustedProxyHops > 0 && index >= 0; index--) {
            String hop = hops.get(index);
            if (!IP_LIKE.matcher(hop).matches()) return null;
            if (!in(INTERNAL, hop)) return hop;
        }
        return null;
    }

    private static String group(String ip) {
        if (ip.indexOf(':') < 0) return ip;
        try {
            // Con dos puntos es una dirección literal: no consulta ningún DNS.
            byte[] address = InetAddress.getByName(ip).getAddress();
            return address.length == 16 ? HexFormat.of().formatHex(address, 0, 8) + "/64" : InetAddress.getByAddress(address).getHostAddress();
        } catch (UnknownHostException notAnAddress) {
            return ip;
        }
    }

    public String resolve(HttpServletRequest request) {
        HttpServletRequest raw = unwrap(request);
        if (trustedProxyHops > 0) {
            List<String> hops = forwardedHops(raw);
            if (!hops.isEmpty()) {
                int index = Math.max(0, hops.size() - trustedProxyHops);
                String candidate = hops.get(index);
                if (IP_LIKE.matcher(candidate).matches()) {
                    while (index > 0 && isIntermediary(hops.get(index)) && IP_LIKE.matcher(hops.get(index - 1)).matches()) index--;
                    return hops.get(index);
                }
            }
        }
        String remote = raw.getRemoteAddr();
        return remote == null || remote.isBlank() ? "unknown" : remote.trim();
    }

    private static List<String> forwardedHops(HttpServletRequest raw) {
        List<String> hops = new ArrayList<>();
        Enumeration<String> headers = raw.getHeaders("X-Forwarded-For");
        while (headers != null && headers.hasMoreElements()) {
            for (String hop : headers.nextElement().split(",")) {
                if (!hop.isBlank()) hops.add(hop.trim());
            }
        }
        return hops;
    }

    private static List<IpAddressMatcher> matchers(String... ranges) {
        return Stream.of(ranges).map(IpAddressMatcher::new).toList();
    }

    private static boolean isIntermediary(String ip) {
        return in(CLOUDFLARE, ip) || in(INTERNAL, ip);
    }

    private static boolean in(List<IpAddressMatcher> ranges, String ip) {
        try {
            return ranges.stream().anyMatch(range -> range.matches(ip));
        } catch (IllegalArgumentException notAnAddress) {
            return false;
        }
    }

    private static HttpServletRequest unwrap(HttpServletRequest request) {
        ServletRequest current = request;
        while (current instanceof ServletRequestWrapper wrapper) {
            current = wrapper.getRequest();
        }
        return current instanceof HttpServletRequest http ? http : request;
    }
}
