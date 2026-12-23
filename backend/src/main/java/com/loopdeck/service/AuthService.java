package com.loopdeck.service;

import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.http.javanet.NetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import com.loopdeck.model.Deck;
import com.loopdeck.model.Note;
import com.loopdeck.model.User;
import com.loopdeck.repository.DeckRepository;
import com.loopdeck.repository.NoteRepository;
import com.loopdeck.repository.PasskeyChallengeRepository;
import com.loopdeck.repository.PasskeyRepository;
import com.loopdeck.security.LoginThrottle;
import com.loopdeck.repository.UserRepository;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import java.time.Instant;
import com.loopdeck.model.RefreshToken;
import com.loopdeck.security.ClosedAccounts;
import com.loopdeck.exception.ConflictException;
import com.loopdeck.exception.ReauthenticationException;
import com.loopdeck.exception.TokenRefreshException;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.loopdeck.util.Emails;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Collections;

@Service
@RequiredArgsConstructor
public class AuthService {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(AuthService.class);

    private final UserRepository userRepository;
    private final DeckRepository deckRepository;
    private final NoteRepository noteRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtEncoder jwtEncoder;
    private final RefreshTokenService refreshTokenService;
    private final com.loopdeck.mapper.UserMapper userMapper;
    private final PasskeyRepository passkeyRepository;
    private final LoginThrottle loginThrottle;
    private final TransactionTemplate transactions;
    private final PasskeyChallengeRepository passkeyChallengeRepository;
    private final ObjectMapper objectMapper = new ObjectMapper();

    private static final int GOOGLE_TIMEOUT_MS = 5000;

    @Value("${google.client-id:CHANGE_ME}")
    private String googleClientId;

    /**
     * Un solo verificador para toda la aplicación: guarda los certificados de Google hasta que caducan,
     * así que la mayoría de los accesos se comprueban sin salir a la red.
     */
    private volatile GoogleIdTokenVerifier googleVerifier;

    public String getGoogleClientId() {
        return googleClientId;
    }

    private String generateToken(User user) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer("loopdeck-backend")
                .issuedAt(now)
                .expiresAt(now.plus(ClosedAccounts.TOKEN_LIFETIME))
                .subject(user.getId())
                .claim("email", user.getEmail())
                .claim("name", user.getName())
                .build();
        org.springframework.security.oauth2.jose.jws.MacAlgorithm alg = org.springframework.security.oauth2.jose.jws.MacAlgorithm.HS256;
        org.springframework.security.oauth2.jwt.JwsHeader jwsHeader = org.springframework.security.oauth2.jwt.JwsHeader.with(alg).build();
        return jwtEncoder.encode(JwtEncoderParameters.from(jwsHeader, claims)).getTokenValue();
    }

    public record RegisterRequest(String email, String name, String password) {}
    public record LoginRequest(String email, String password) {}
    public record AuthResponse(String token, String refreshToken, UserDto user) {}
    public record UserDto(String id, String email, String name) {}

    @Transactional
    public AuthResponse register(RegisterRequest req) {
        String email = Emails.normalize(req.email());
        if (userRepository.existsByEmail(email)) {
            throw new IllegalArgumentException("Email already in use");
        }
        User user = userMapper.toEntity(new RegisterRequest(email, req.name(), req.password()));
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        userRepository.save(user);

        String token = this.generateToken(user);
        return new AuthResponse(token, refreshTokenService.createRefreshToken(user.getId()).getPlainToken(), userMapper.toDto(user));
    }

    /** Abre una sesión de la cuenta: el JWT y un token de refresco nuevo. */
    public AuthResponse issueSession(User user) {
        return new AuthResponse(generateToken(user), refreshTokenService.createRefreshToken(user.getId()).getPlainToken(), userMapper.toDto(user));
    }

    /** {@code visitor} identifica a quien prueba, para que sus fallos no bloqueen al dueño de la cuenta. */
    public AuthResponse login(LoginRequest req, String visitor) {
        String email = Emails.normalize(req.email());
        loginThrottle.attempt(email, visitor);
        User user = userRepository.findByEmail(email).orElse(null);

        if (user == null || user.getPasswordHash() == null) {
            // El mismo trabajo que comprobar una contraseña, para que lo que tarda no diga si el correo tiene cuenta.
            passwordEncoder.encode("sin-cuenta-o-sin-clave");
        }
        // Una cuenta sin contraseña (solo Google o clave de acceso) no admite este inicio de sesión.
        if (user == null || user.getPasswordHash() == null
                || !passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw new IllegalArgumentException("Invalid credentials");
        }
        String checkedHash = user.getPasswordHash();
        String userId = user.getId();
        AuthResponse session = transactions.execute(status -> {
            refreshTokenService.lockAccount(userId);
            // Comprobar la contraseña tarda: si mientras tanto se ha cambiado, la antigua ya no abre sesión.
            User current = userRepository.findById(userId)
                    .filter(found -> checkedHash.equals(found.getPasswordHash()))
                    .orElseThrow(() -> new IllegalArgumentException("Invalid credentials"));
            return issueSession(current);
        });
        loginThrottle.succeeded(email, visitor);
        return session;
    }

    /**
     * Anula lo que permitiría volver a entrar sin la credencial actual: las sesiones y las altas de llave a medias
     * (una pedida antes con la contraseña antigua dejaría una llave nueva). Los enlaces de recuperación siguen
     * valiendo: van al correo del dueño, y si se anularan, un intruso que cambiara la contraseña una y otra vez
     * le impediría recuperar la cuenta.
     */
    private void revokeAccess(String userId, boolean removePasskeys) {
        refreshTokenService.deleteByUserId(userId);
        passkeyChallengeRepository.deleteByUserId(userId);
        if (removePasskeys) passkeyRepository.deleteByUserId(userId);
    }

    /** Identidad verificada por Google: id estable ({@code sub}), correo verificado y nombre. */
    record GoogleIdentity(String id, String email, String name) {}

    /**
     * La comprobación con Google va fuera de la transacción: mientras Google responde no se retiene
     * ninguna conexión de la base de datos. Solo el alta o la vinculación de la cuenta es atómica.
     */
    public AuthResponse googleLogin(String credential) {
        GoogleIdentity identity = verifyGoogleCredential(credential);
        return transactions.execute(status -> processGoogleUser(identity.id(), identity.email(), identity.name()));
    }

    private GoogleIdentity verifyGoogleCredential(String credential) {
        try {
            // Primero como ID token (botón de Google); si no lo es, como access token.
            GoogleIdToken.Payload payload = verifyIdToken(credential);
            if (payload != null) {
                if (!Boolean.TRUE.equals(payload.getEmailVerified())) {
                    throw new IllegalArgumentException("El email de Google no está verificado");
                }
                return new GoogleIdentity(payload.getSubject(), payload.getEmail(), (String) payload.get("name"));
            }

            HttpURLConnection tokenInfoConn = open("https://oauth2.googleapis.com/tokeninfo?access_token="
                    + URLEncoder.encode(credential, StandardCharsets.UTF_8));
            if (tokenInfoConn.getResponseCode() != 200) {
                throw new IllegalArgumentException("Token de Google inválido o expirado");
            }
            JsonNode tokenInfoJson = readJson(tokenInfoConn);

            if (googleClientId != null && !googleClientId.isBlank()) {
                String aud = tokenInfoJson.path("aud").asText("");
                String azp = tokenInfoJson.path("azp").asText("");
                String issuedTo = tokenInfoJson.path("issued_to").asText("");
                if (!googleClientId.equals(aud) && !googleClientId.equals(azp) && !googleClientId.equals(issuedTo)) {
                    throw new IllegalArgumentException("Token de Google no emitido para esta aplicación");
                }
            }
            // Sin email verificado no se crea ni se vincula ninguna cuenta: el email es lo que une
            // el inicio de sesión de Google con una cuenta de LoopDeck que ya existe.
            if (!tokenInfoJson.path("email_verified").asBoolean(false)) {
                throw new IllegalArgumentException("El email de Google no está verificado");
            }

            String googleId = tokenInfoJson.path("sub").asText("");
            String email = tokenInfoJson.path("email").asText("");
            if (googleId.isBlank() || email.isBlank()) {
                throw new IllegalArgumentException("Token de Google sin identidad");
            }
            return new GoogleIdentity(googleId, email, fetchGoogleName(credential));
        } catch (IOException e) {
            log.error("Error al verificar con Google", e);
            throw new IllegalArgumentException("Error al verificar credenciales de Google");
        }
    }

    /**
     * Confirma que quien tiene la sesión es el dueño de la cuenta antes de una acción sensible (por ejemplo,
     * añadir una llave de acceso): con la contraseña si la cuenta tiene una; si solo entra con Google, con una
     * credencial de Google reciente de la misma identidad. Los fallos cuentan para el límite de intentos.
     */
    public void confirmIdentity(String userId, String password, String googleCredential) {
        String key = "reauth:" + userId;
        loginThrottle.attempt(key, "");
        User user = userRepository.findById(userId).orElse(null);
        boolean confirmed = false;
        if (user != null && user.getPasswordHash() != null) {
            confirmed = password != null && !password.isEmpty()
                    && passwordEncoder.matches(password, user.getPasswordHash());
        } else if (user != null && user.getGoogleId() != null && googleCredential != null && !googleCredential.isBlank()) {
            try {
                confirmed = user.getGoogleId().equals(verifyGoogleCredential(googleCredential).id());
            } catch (IllegalArgumentException e) {
                confirmed = false;
            }
        }
        if (!confirmed) {
            throw new ReauthenticationException("Confirma tu identidad para continuar");
        }
        loginThrottle.succeeded(key, "");
    }

    /**
     * Cambia la contraseña: exige la actual, cierra todas las sesiones de la cuenta (también las de otros
     * dispositivos) y abre una nueva para quien la cambia. Con {@code removePasskeys} borra también las llaves de
     * acceso, por si alguna es de otra persona.
     */
    @Transactional
    public AuthResponse changePassword(String userId, String currentPassword, String newPassword, boolean removePasskeys) {
        String key = "reauth:" + userId;
        loginThrottle.attempt(key, "");
        refreshTokenService.lockAccount(userId);
        User user = userRepository.findById(userId).orElseThrow(() -> new IllegalArgumentException("User not found"));
        if (user.getPasswordHash() == null) {
            throw new ConflictException("Tu cuenta entra con Google y no tiene contraseña que cambiar");
        }
        if (currentPassword == null || !passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw new ReauthenticationException("La contraseña actual no es correcta");
        }
        loginThrottle.succeeded(key, "");
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        userRepository.save(user);
        revokeAccess(userId, removePasskeys);
        return issueSession(user);
    }

    /** Cierra todas las sesiones de la cuenta: ningún token de refresco sigue sirviendo, ni las llaves si se pide. */
    @Transactional
    public void logoutAll(String userId, boolean removePasskeys) {
        revokeAccess(userId, removePasskeys);
    }

    private GoogleIdToken.Payload verifyIdToken(String credential) {
        try {
            GoogleIdToken idToken = googleVerifier().verify(credential);
            return idToken == null ? null : idToken.getPayload();
        } catch (GeneralSecurityException | IOException | IllegalArgumentException e) {
            // No es un ID token válido: se prueba como access token.
            return null;
        }
    }

    private GoogleIdTokenVerifier googleVerifier() {
        GoogleIdTokenVerifier verifier = googleVerifier;
        if (verifier == null) {
            synchronized (this) {
                verifier = googleVerifier;
                if (verifier == null) {
                    verifier = new GoogleIdTokenVerifier.Builder(new NetHttpTransport(), GsonFactory.getDefaultInstance())
                            .setAudience(Collections.singletonList(googleClientId))
                            .build();
                    googleVerifier = verifier;
                }
            }
        }
        return verifier;
    }

    private String fetchGoogleName(String accessToken) {
        try {
            HttpURLConnection conn = open("https://www.googleapis.com/oauth2/v3/userinfo");
            conn.setRequestProperty("Authorization", "Bearer " + accessToken);
            if (conn.getResponseCode() == 200) {
                JsonNode json = readJson(conn);
                if (json.hasNonNull("name")) {
                    return json.get("name").asText();
                }
            }
        } catch (IOException e) {
            log.debug("No se pudo obtener el nombre desde Google userinfo", e);
        }
        return null;
    }

    private static HttpURLConnection open(String url) throws IOException {
        HttpURLConnection conn = (HttpURLConnection) URI.create(url).toURL().openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(GOOGLE_TIMEOUT_MS);
        conn.setReadTimeout(GOOGLE_TIMEOUT_MS);
        return conn;
    }

    private JsonNode readJson(HttpURLConnection conn) throws IOException {
        try (InputStream in = conn.getInputStream()) {
            return objectMapper.readTree(in);
        }
    }

    AuthResponse processGoogleUser(String googleId, String rawEmail, String name) {
        String email = Emails.normalize(rawEmail);
        User user = userRepository.findByGoogleId(googleId)
                .orElseGet(() -> userRepository.findByEmail(email)
                        .orElse(null));

        if (user == null) {
            user = User.builder()
                    .id(java.util.UUID.randomUUID().toString())
                    .email(email)
                    .name(name != null ? name : email.split("@")[0])
                    .googleId(googleId)
                    .build();
            userRepository.save(user);

        } else if (user.getGoogleId() == null) {
            // Cuenta creada antes con ese correo y una contraseña, sin haber verificado el correo: quien la
            // registró pudo no ser el dueño del correo. Al vincularla, la contraseña, las sesiones abiertas
            // y las claves de acceso anteriores dejan de valer; el dueño entra desde ahora con Google.
            refreshTokenService.lockAccount(user.getId());
            user.setGoogleId(googleId);
            user.setPasswordHash(null);
            userRepository.save(user);
            revokeAccess(user.getId(), true);
            log.info("Cuenta vinculada a Google: se revocan contraseña, sesiones y claves de acceso previas");
        } else if (!googleId.equals(user.getGoogleId())) {
            // El correo coincide pero la cuenta ya pertenece a otra identidad de Google.
            throw new IllegalArgumentException("Esta cuenta ya está vinculada a otra cuenta de Google");
        }

        String token = this.generateToken(user);
        return new AuthResponse(token, refreshTokenService.createRefreshToken(user.getId()).getPlainToken(), userMapper.toDto(user));
    }

    /**
     * Canjea el token de refresco por un JWT nuevo y un token de refresco nuevo (rotación). La revocación
     * de la familia ante una reutilización se confirma dentro de {@code rotate}, así que este método no es
     * transaccional: la excepción no debe deshacerla.
     */
    public AuthResponse refreshToken(String requestRefreshToken) {
        RefreshToken next = refreshTokenService.rotate(requestRefreshToken);
        User user = userRepository.findById(next.getUserId()).orElseThrow(() -> new TokenRefreshException("User not found"));
        return new AuthResponse(generateToken(user), next.getPlainToken(), userMapper.toDto(user));
    }

    public void logout(String requestRefreshToken) {
        refreshTokenService.deleteByToken(requestRefreshToken);
    }

    @Transactional(readOnly = true)
    public UserDto me(String userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));
        return userMapper.toDto(user);
    }
}
