package com.loopdeck.controller;

import tools.jackson.databind.ObjectMapper;
import com.loopdeck.service.AuthService;
import com.loopdeck.service.RefreshTokenService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import com.loopdeck.config.SecurityConfig;
import com.loopdeck.interceptor.RateLimitInterceptor;

@WebMvcTest(AuthController.class)
@MockitoBean(types = com.loopdeck.service.SiblingBurying.class)
@Import({com.loopdeck.security.TrustedOrigins.class, com.loopdeck.security.ClientIp.class})
@AutoConfigureMockMvc(addFilters = false) // Disable security for unit testing controller
public class AuthControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private AuthService authService;

    @MockitoBean
    private RefreshTokenService refreshTokenService;
    
    @MockitoBean
    private RateLimitInterceptor rateLimitInterceptor;

    @org.junit.jupiter.api.BeforeEach
    void setUp() throws Exception {
        when(rateLimitInterceptor.preHandle(any(), any(), any())).thenReturn(true);
    }

    @Test
    public void testGoogleLogin_acceptsCredential() throws Exception {
        AuthService.AuthResponse mockResponse = new AuthService.AuthResponse("token", "refresh", null);
        when(authService.googleLogin("my-credential")).thenReturn(mockResponse);

        AuthController.GoogleLoginBody body = new AuthController.GoogleLoginBody("my-credential", null);
        
        mockMvc.perform(post("/api/auth/google")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk());
    }

    @Test
    public void testGoogleLogin_acceptsToken() throws Exception {
        AuthService.AuthResponse mockResponse = new AuthService.AuthResponse("token", "refresh", null);
        when(authService.googleLogin("my-token")).thenReturn(mockResponse);

        AuthController.GoogleLoginBody body = new AuthController.GoogleLoginBody(null, "my-token");

        mockMvc.perform(post("/api/auth/google")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk());
    }
    
    @Test
    public void testGoogleLogin_rejectsEmpty() throws Exception {
        AuthController.GoogleLoginBody body = new AuthController.GoogleLoginBody("", null);

        mockMvc.perform(post("/api/auth/google")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isBadRequest());
    }

    @Test
    public void testUtf8Encoding() throws Exception {
        AuthService.AuthResponse mockResponse = new AuthService.AuthResponse(
            "token", "refresh", 
            new AuthService.UserDto("1", "test@test.com", "Sesi\u00f3n"));
        when(authService.login(any(), any())).thenReturn(mockResponse);

        AuthController.LoginBody body = new AuthController.LoginBody("test@test.com", "password");

        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.user.name").value("Sesi\u00f3n"));
    }
    @Test void invalidRegistrationAndLoginNeverReachTheService() throws Exception {
        mockMvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"invalid\",\"name\":\"\",\"password\":\"x\"}"))
            .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"invalid\",\"password\":\"\"}"))
            .andExpect(status().isBadRequest());
        org.mockito.Mockito.verifyNoInteractions(authService);
    }

    @Test void refreshCookieIsScopedToAuthAndClearsTheLegacyRootCookie() throws Exception {
        when(authService.refreshToken("refresh")).thenReturn(new AuthService.AuthResponse("token", "refresh", null));
        var result = mockMvc.perform(post("/api/auth/refresh")
                .cookie(new jakarta.servlet.http.Cookie("refreshToken", "refresh"))
                .header("Origin", "http://localhost:5173"))
            .andExpect(status().isOk())
            .andReturn();
        var cookies = result.getResponse().getHeaders("Set-Cookie");
        org.junit.jupiter.api.Assertions.assertTrue(cookies.stream().anyMatch(c -> c.startsWith("refreshToken=refresh") && c.contains("Path=/api/auth") && c.contains("HttpOnly")));
        org.junit.jupiter.api.Assertions.assertTrue(cookies.stream().anyMatch(c -> c.startsWith("refreshToken=;") && c.contains("Path=/;") && c.contains("Max-Age=0")));
    }

    @Test void refreshAndLogoutRejectForeignOrigins() throws Exception {
        mockMvc.perform(post("/api/auth/refresh")
                .cookie(new jakarta.servlet.http.Cookie("refreshToken", "refresh"))
                .header("Origin", "https://evil.example"))
            .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/auth/logout")
                .cookie(new jakarta.servlet.http.Cookie("refreshToken", "refresh"))
                .header("Origin", "https://evil.example"))
            .andExpect(status().isForbidden());
        org.mockito.Mockito.verifyNoInteractions(authService);
    }
}

