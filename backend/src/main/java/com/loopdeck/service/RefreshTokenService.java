package com.loopdeck.service;

import com.loopdeck.exception.TokenRefreshException;
import com.loopdeck.model.RefreshToken;
import com.loopdeck.repository.RefreshTokenRepository;
import com.loopdeck.security.RefreshCookies;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Refresh tokens con rotación. Cada refresco emite un token nuevo de la misma familia (la sesión de un
 * dispositivo) y deja el anterior marcado como rotado.
 *
 * <p>Duración: la sesión se desliza con el uso (30 días sin abrir la app) y nunca supera 60 días desde
 * el inicio de sesión; pasado ese tope hay que entrar de nuevo. Antes era de 365 días sin rotación.
 *
 * <p>Cuando llega un token ya rotado:
 * <ul>
 *   <li><b>Refrescos a la vez.</b> Dos pestañas (o la PWA y una pestaña) pueden refrescar con la misma cookie.
 *       Hasta {@value #GRACE_SECONDS} segundos después de rotar recibe otro sucesor, hasta
 *       {@value #MAX_GRACE_SUCCESSORS} veces, y los anteriores siguen valiendo.</li>
 *   <li><b>Respuesta perdida.</b> Si ninguno de sus sucesores se ha usado nunca, lo más probable es que la
 *       respuesta no llegara (cobertura). Se anulan esos sucesores y se emite otro.</li>
 *   <li><b>Reutilización.</b> Si algún sucesor ya se usó, hay dos copias en circulación: se revoca la familia.</li>
 * </ul>
 *
 * <p>Quién gana con un token robado: si el ladrón repite uno antiguo cuyo sucesor tiene su dueño sin usar, consigue
 * una sesión, pero anula la del dueño, y en cuanto este vuelve a abrir la app y presenta su token anulado queda
 * probado que la respuesta sí llegó: se revoca la familia entera, también la del ladrón. Es menos de lo que
 * consigue dentro de la gracia, donde las dos sesiones conviven sin que nada las delate, y lo mismo que robando el
 * token vigente. Un token cuyo sucesor ya se usó no le sirve de nada.
 */
@Service
public class RefreshTokenService {
    private static final Logger log = LoggerFactory.getLogger(RefreshTokenService.class);

    static final long GRACE_SECONDS = 30;
    static final int MAX_GRACE_SUCCESSORS = 3;

    static final Duration IDLE_LIFETIME = RefreshCookies.MAX_AGE;
    static final Duration ABSOLUTE_LIFETIME = Duration.ofDays(60);
    static final Duration ROTATION_GRACE = Duration.ofSeconds(GRACE_SECONDS);

    private final RefreshTokenRepository refreshTokenRepository;

    public RefreshTokenService(RefreshTokenRepository refreshTokenRepository) {
        this.refreshTokenRepository = refreshTokenRepository;
    }

    public Optional<RefreshToken> findByToken(String token) {
        // Hash the plain token before querying the database.
        String hashedToken = RefreshToken.hashToken(token);
        return refreshTokenRepository.findByToken(hashedToken);
    }

    /** Abre una familia nueva (inicio de sesión). */
    public RefreshToken createRefreshToken(String userId) {
        Instant now = Instant.now();
        RefreshToken refreshToken = new RefreshToken(userId, now.plus(IDLE_LIFETIME), now.plus(ABSOLUTE_LIFETIME));
        return refreshTokenRepository.save(refreshToken);
    }

    /**
     * Canjea un token por su sucesor. Lanza {@link TokenRefreshException} si no existe, caducó o es una
     * reutilización; en este último caso la revocación de la familia se confirma pese a la excepción.
     */
    @Transactional(noRollbackFor = TokenRefreshException.class)
    public RefreshToken rotate(String plainToken) {
        String hash = RefreshToken.hashToken(plainToken);
        // Primero la cuenta y después el token: quien esperaba detrás de un cierre de sesiones ya no lo encuentra.
        refreshTokenRepository.findUserIdByToken(hash).ifPresent(refreshTokenRepository::lockAccount);
        RefreshToken token = refreshTokenRepository.findByToken(hash)
                .orElseThrow(() -> new TokenRefreshException("Refresh token is not in database!"));
        Instant now = Instant.now();

        if (token.getExpiryDate().isBefore(now)) {
            refreshTokenRepository.delete(token);
            throw new TokenRefreshException("Refresh token was expired. Please make a new signin request");
        }
        if (token.getSupersededAt() != null) {
            throw reuseDetected(token, "se usa un token que se dio por perdido");
        }

        if (token.getRotatedAt() == null) {
            token.setRotatedAt(now);
        } else if (now.isBefore(token.getRotatedAt().plus(ROTATION_GRACE)) && token.getGraceSuccessors() < MAX_GRACE_SUCCESSORS) {
            token.setGraceSuccessors(token.getGraceSuccessors() + 1);
        } else {
            replaceLostSuccessors(token, now);
        }
        refreshTokenRepository.save(token);
        return refreshTokenRepository.save(successorOf(token, now));
    }

    /** Anula los sucesores sin usar de un token y deja que se emita otro, o revoca la familia si alguno se usó. */
    private void replaceLostSuccessors(RefreshToken token, Instant now) {
        List<RefreshToken> successors = refreshTokenRepository.findByFamilyIdAndParentId(token.getFamilyId(), token.getId());
        // Sin sucesores conocidos (rotado por una versión anterior) no hay forma de saberlo: se trata como robo.
        if (successors.isEmpty() || successors.stream().anyMatch(successor -> successor.getRotatedAt() != null)) {
            throw reuseDetected(token, "su sucesor ya se había usado");
        }
        for (RefreshToken successor : successors) {
            if (successor.getSupersededAt() == null) successor.setSupersededAt(now);
        }
        // Empieza otra gracia: el reintento también puede llegar desde dos pestañas a la vez.
        token.setRotatedAt(now);
        token.setGraceSuccessors(0);
        log.info("Respuesta de renovación perdida: se anula el sucesor sin usar y se emite otro");
    }

    private TokenRefreshException reuseDetected(RefreshToken token, String reason) {
        refreshTokenRepository.deleteByFamilyId(token.getFamilyId());
        log.warn("Refresh token rotado reutilizado ({}): se revoca la familia de sesión", reason);
        return new TokenRefreshException("Refresh token reuse detected");
    }

    private static RefreshToken successorOf(RefreshToken token, Instant now) {
        Instant next = now.plus(IDLE_LIFETIME);
        return new RefreshToken(token, next.isAfter(token.getAbsoluteExpiry()) ? token.getAbsoluteExpiry() : next);
    }

    /** Cierra la sesión de este dispositivo: revoca toda la familia del token. */
    @Transactional
    public void deleteByToken(String token) {
        String hash = RefreshToken.hashToken(token);
        refreshTokenRepository.findUserIdByToken(hash).ifPresent(refreshTokenRepository::lockAccount);
        refreshTokenRepository.findByToken(hash)
                .ifPresent(found -> refreshTokenRepository.deleteByFamilyId(found.getFamilyId()));
    }

    /**
     * Pone en fila, hasta que acabe la transacción, todo lo que da o quita acceso a la cuenta. Hay que llamarlo
     * antes de leer lo que se va a comprobar: así nadie entra con una credencial que otra petición está anulando.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void lockAccount(String userId) {
        refreshTokenRepository.lockAccount(userId);
    }

    /** Revoca todas las familias de la cuenta. */
    @Transactional
    public void deleteByUserId(String userId) {
        refreshTokenRepository.lockAccount(userId);
        refreshTokenRepository.deleteByUserId(userId);
    }

    /** Purga diaria de sesiones caducadas para que la tabla no crezca sin límite. */
    @Scheduled(cron = "0 1 4 * * *", zone = "Europe/Madrid")
    @Transactional
    public void purgeExpired() {
        int deleted = refreshTokenRepository.deleteExpiredBefore(Instant.now());
        if (deleted > 0) {
            log.info("Refresh tokens caducados eliminados: {}", deleted);
        }
    }
}
