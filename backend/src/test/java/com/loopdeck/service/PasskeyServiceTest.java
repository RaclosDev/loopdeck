package com.loopdeck.service;

import com.loopdeck.exception.ReauthenticationException;
import com.loopdeck.repository.PasskeyChallengeRepository;
import com.loopdeck.repository.PasskeyRepository;
import com.loopdeck.repository.UserRepository;
import com.yubico.webauthn.RelyingParty;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class PasskeyServiceTest {

    @Test
    void blankNamesGetADefault() {
        assertThat(PasskeyService.cleanName(null)).isEqualTo("Llave de acceso");
        assertThat(PasskeyService.cleanName("  ")).isEqualTo("Llave de acceso");
    }

    @Test
    void namesAreTrimmedStrippedOfControlCharactersAndCapped() {
        assertThat(PasskeyService.cleanName("  Mi Mac ")).isEqualTo("Mi Mac");
        assertThat(PasskeyService.cleanName("x".repeat(100))).hasSize(PasskeyService.MAX_NAME_LENGTH);
    }

    @Test
    void registrationOptionsAreNotIssuedWithoutConfirmingTheIdentity() {
        RelyingParty relyingParty = mock(RelyingParty.class);
        PasskeyChallengeRepository challenges = mock(PasskeyChallengeRepository.class);
        PasskeyRepository passkeys = mock(PasskeyRepository.class);
        UserRepository users = mock(UserRepository.class);
        AuthService auth = mock(AuthService.class);
        doThrow(new ReauthenticationException("Confirma tu identidad para continuar"))
                .when(auth).confirmIdentity("u1", null, null);
        PasskeyService service = new PasskeyService(relyingParty, passkeys, challenges, users, auth, mock(RefreshTokenService.class));

        assertThatThrownBy(() -> service.startRegistration("u1", null, null))
                .isInstanceOf(ReauthenticationException.class);

        verifyNoInteractions(relyingParty, challenges);
    }

    private final RelyingParty relyingParty = mock(RelyingParty.class);
    private final PasskeyRepository passkeys = mock(PasskeyRepository.class);
    private final PasskeyChallengeRepository challenges = mock(PasskeyChallengeRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final PasskeyService service = new PasskeyService(relyingParty, passkeys, challenges, users,
            mock(AuthService.class), mock(RefreshTokenService.class));

    private void challenge(String owner, java.time.Duration remaining) {
        when(users.findById("u1")).thenReturn(java.util.Optional.of(com.loopdeck.model.User.builder().id("u1").email("a@example.com").build()));
        when(challenges.findByIdForUpdate("reto")).thenReturn(java.util.Optional.of(com.loopdeck.model.PasskeyChallenge.builder()
                .id("reto").userId(owner).requestJson("{}").expiresAt(java.time.Instant.now().plus(remaining)).build()));
    }

    @Test
    void aChallengeOnlyWorksForItsAccountItsPurposeAndItsTime() {
        java.time.Duration valid = java.time.Duration.ofMinutes(1);
        challenge("otra-cuenta", valid);
        assertThatThrownBy(() -> service.finishRegistration("u1", "reto", "{}", "")).hasMessageContaining("demasiado tiempo");
        challenge("u1", java.time.Duration.ofSeconds(-1));
        assertThatThrownBy(() -> service.finishRegistration("u1", "reto", "{}", "")).hasMessageContaining("demasiado tiempo");
        // El de un alta no vale para entrar, ni el de entrar una vez caducado.
        challenge("u1", valid);
        assertThat(service.finishLogin("reto", "{}")).isEmpty();
        challenge(null, java.time.Duration.ofSeconds(-1));
        assertThat(service.finishLogin("reto", "{}")).isEmpty();
        verifyNoInteractions(relyingParty, passkeys);
    }

    @Test
    void anAccountCannotAddMoreKeysThanTheMaximum() {
        challenge("u1", java.time.Duration.ofMinutes(1));
        when(passkeys.countByUserId("u1")).thenReturn((long) PasskeyService.MAX_PASSKEYS);
        assertThatThrownBy(() -> service.startRegistration("u1", "clave", null)).hasMessageContaining("Ya tienes 10");
        assertThatThrownBy(() -> service.finishRegistration("u1", "reto", "{}", "")).hasMessageContaining("Ya tienes 10");
        verifyNoInteractions(relyingParty);
    }
}
