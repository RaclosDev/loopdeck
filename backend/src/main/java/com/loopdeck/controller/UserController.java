package com.loopdeck.controller;

import com.loopdeck.security.RefreshCookies;
import com.loopdeck.service.AccountService;
import com.loopdeck.service.AuthService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;


@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
public class UserController {

    private final AuthService authService;
    private final AccountService accountService;

    @GetMapping("/me")
    public ResponseEntity<AuthService.UserDto> getMe(Authentication auth) {
        return ResponseEntity.ok(authService.me(auth.getName()));
    }

    /**
     * Todos los datos del usuario en un JSON descargable. Se prepara entero en un archivo temporal y después se
     * envía: una descarga lenta no retiene la base de datos y, si algo falla al prepararla, responde un error en vez
     * de un archivo a medias que parezca completo.
     */
    @GetMapping("/me/export")
    public void export(Authentication auth, HttpServletResponse response) throws IOException {
        accountService.requireAccount(auth.getName());
        Path file = Files.createTempFile("loopdeck-datos", ".json");
        try {
            try (OutputStream out = new BufferedOutputStream(Files.newOutputStream(file), 64 * 1024)) {
                accountService.exportTo(auth.getName(), out);
            }
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding("UTF-8");
            response.setHeader(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"loopdeck-datos.json\"");
            response.setContentLengthLong(Files.size(file));
            Files.copy(file, response.getOutputStream());
        } finally {
            Files.deleteIfExists(file);
        }
    }

    /** Versión (versionCode) de la app de Android de Google Play con la que se está usando la cuenta. */
    public record AndroidAppVersionBody(@NotNull @Min(1) @Max(100_000) Integer version) {
    }

    /** La app de Android cuenta con qué versión se está usando la cuenta (siempre la del token). */
    @PutMapping("/me/android-app")
    public ResponseEntity<Void> recordAndroidAppVersion(Authentication auth, @Valid @RequestBody AndroidAppVersionBody body) {
        accountService.recordAndroidAppVersion(auth.getName(), body.version());
        return ResponseEntity.noContent().build();
    }

    public record TimeZoneBody(@NotBlank @Size(max = 64) String timeZone) {
    }

    /** Zona horaria del dispositivo (nombre IANA, como {@code America/Mexico_City}): el día de estudio empieza a sus 4:00. */
    /** {@code changed}: la cuenta tenía otra zona, así que los recuentos ya pedidos pueden ser de otro día. */
    public record TimeZoneResult(boolean changed) {}

    @PutMapping("/me/time-zone")
    public ResponseEntity<TimeZoneResult> setTimeZone(Authentication auth, @Valid @RequestBody TimeZoneBody body) {
        return ResponseEntity.ok(new TimeZoneResult(accountService.setTimeZone(auth.getName(), body.timeZone())));
    }

    public record ChangePasswordBody(
            @NotBlank @Size(max = 100) String currentPassword,
            @NotBlank @Size(min = 6) @NewPassword String newPassword,
            /** Borrar también las llaves de acceso de la cuenta. Opcional; por defecto se conservan. */
            Boolean removePasskeys) {
    }

    /**
     * Cambia la contraseña. Cierra las sesiones de todos los dispositivos y abre una nueva en este, con su
     * cookie y su JWT.
     */
    @PutMapping("/me/password")
    public ResponseEntity<AuthController.AuthResponseDto> changePassword(
            Authentication auth, @Valid @RequestBody ChangePasswordBody body) {
        AuthService.AuthResponse res = authService.changePassword(auth.getName(), body.currentPassword(), body.newPassword(),
                Boolean.TRUE.equals(body.removePasskeys()));
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, RefreshCookies.issue(res.refreshToken()).toString())
                .header(HttpHeaders.SET_COOKIE, RefreshCookies.clearLegacy().toString())
                .body(new AuthController.AuthResponseDto(res.token(), res.user()));
    }

    /**
     * Cierra todas las sesiones de la cuenta, también este dispositivo. Los JWT ya emitidos caducan solos en
     * 15 minutos como máximo; después ninguna cookie de refresco sirve. Con {@code removePasskeys} borra además las
     * llaves de acceso, que si no permiten volver a entrar a quien tenga una.
     */
    @DeleteMapping("/me/sessions")
    public ResponseEntity<Void> logoutEverywhere(Authentication auth, @RequestParam(defaultValue = "false") boolean removePasskeys) {
        authService.logoutAll(auth.getName(), removePasskeys);
        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, RefreshCookies.clear().toString())
                .header(HttpHeaders.SET_COOKIE, RefreshCookies.clearLegacy().toString())
                .build();
    }

    /**
     * Borra la cuenta y todos sus datos, y cierra la sesión en este dispositivo. Pide la misma confirmación de
     * identidad que añadir una llave: con solo una sesión abierta no se puede borrar la cuenta de otra persona.
     */
    @DeleteMapping("/me")
    public ResponseEntity<Void> delete(Authentication auth, @Valid @RequestBody(required = false) PasskeyController.Reauth body) {
        authService.confirmIdentity(auth.getName(), body == null ? null : body.password(), body == null ? null : body.googleCredential());
        accountService.delete(auth.getName());
        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, RefreshCookies.clear().toString())
                .header(HttpHeaders.SET_COOKIE, RefreshCookies.clearLegacy().toString())
                .build();
    }
}
