package com.loopdeck.security;

import com.loopdeck.interceptor.RateLimitInterceptor;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ClientIpTest {

    private static MockHttpServletRequest request(String remote, String forwardedFor) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/login");
        request.setRemoteAddr(remote);
        if (forwardedFor != null) request.addHeader("X-Forwarded-For", forwardedFor);
        return request;
    }

    @Test
    void usesTheHopAddedByTheTrustedProxyNotTheFirstValue() {
        ClientIp ip = new ClientIp(1);
        assertEquals("203.0.113.7", ip.resolve(request("10.0.0.2", "1.2.3.4, 203.0.113.7")));
    }

    @Test
    void fallsBackToTheConnectionWithoutProxyOrWithMalformedValues() {
        ClientIp ip = new ClientIp(1);
        assertEquals("10.0.0.2", ip.resolve(request("10.0.0.2", null)));
        assertEquals("10.0.0.2", ip.resolve(request("10.0.0.2", "<script>")));
        assertEquals("10.0.0.2", new ClientIp(0).resolve(request("10.0.0.2", "203.0.113.7")));
    }

    @Test
    void skipsTheCloudflareAndInternalHopsUntilTheVisitor() {
        ClientIp ip = new ClientIp(1);
        assertEquals("203.0.113.7", ip.resolve(request("10.0.0.2", "203.0.113.7, 172.68.10.4")));
        assertEquals("203.0.113.7", ip.resolve(request("10.0.0.2", "203.0.113.7, 172.68.10.4, 10.20.3.4")));
        assertEquals("2001:db8::7", ip.resolve(request("10.0.0.2", "2001:db8::7, 2606:4700:10::1")));
        // Lo que se invente el visitante queda a la izquierda de su dirección real y no cuenta.
        assertEquals("203.0.113.7", ip.resolve(request("10.0.0.2", "1.2.3.4, 162.158.1.1, 203.0.113.7, 172.68.10.4")));
        assertEquals("172.68.10.4", ip.resolve(request("10.0.0.2", "172.68.10.4")));
        assertEquals("172.68.10.4", ip.resolve(request("10.0.0.2", "<script>, 172.68.10.4")));
    }

    @Test
    void visitorsBehindTheSameEdgeGetSeparateBuckets() throws Exception {
        RateLimitInterceptor limiter = new RateLimitInterceptor(new ClientIp(1));
        for (int i = 0; i < 60; i++) {
            assertTrue(limiter.preHandle(request("10.0.0.2", "198.51.100.1"), new MockHttpServletResponse(), null));
        }
        assertFalse(limiter.preHandle(request("10.0.0.2", "198.51.100.1"), new MockHttpServletResponse(), null));
        assertTrue(limiter.preHandle(request("10.0.0.2", "198.51.100.2"), new MockHttpServletResponse(), null));
    }

    @Test
    void spoofedAddressesStillHitTheConnectionCap() throws Exception {
        RateLimitInterceptor limiter = new RateLimitInterceptor(new ClientIp(1));
        int allowed = 0;
        for (int i = 0; i < 1300; i++) {
            String spoofed = "198.51." + (i / 250) + "." + (i % 250);
            if (limiter.preHandle(request("192.0.2.9", spoofed), new MockHttpServletResponse(), null)) allowed++;
        }
        assertEquals(1200, allowed);
    }

    @Test
    void aWholeIpv6HomeNetworkSharesTheLimitHoweverItIsWritten() {
        ClientIp ip = new ClientIp(1);
        String one = ip.identify(request("10.0.0.2", "2001:db8:1:2::7")).key();
        assertEquals(one, ip.identify(request("10.0.0.2", "2001:0DB8:1:2:ffff:1:2:3")).key());
        assertFalse(one.equals(ip.identify(request("10.0.0.2", "2001:db8:1:3::7")).key()));
        assertEquals("203.0.113.7", ip.identify(request("10.0.0.2", "::ffff:203.0.113.7")).key());
        assertEquals("203.0.113.7", ip.identify(request("10.0.0.2", "203.0.113.7")).key());
    }

    /** Agotar los límites desde una red no puede dejar sin servicio a quien entra por otro sitio. */
    @Test
    void nobodyCanUseUpTheLimitOfThoseWhoComeInElsewhere() throws Exception {
        RateLimitInterceptor limiter = new RateLimitInterceptor(new ClientIp(1));
        int allowed = 0;
        for (int i = 0; i < 7000; i++) {
            String rotating = "2001:db8:" + Integer.toHexString(i) + "::1, 172.68.10.4";
            if (limiter.preHandle(request("10.0.0.2", rotating), new MockHttpServletResponse(), null)) allowed++;
        }
        assertEquals(6000, allowed, "un nodo de Cloudflare tiene tope, pero alto");
        assertTrue(limiter.preHandle(request("10.0.0.2", "203.0.113.7, 172.68.10.5"), new MockHttpServletResponse(), null));
        assertTrue(limiter.preHandle(request("10.0.0.2", "203.0.113.8"), new MockHttpServletResponse(), null));
    }
}
