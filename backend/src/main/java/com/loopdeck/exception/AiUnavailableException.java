package com.loopdeck.exception;

public class AiUnavailableException extends RuntimeException {
    private final boolean charged;

    public AiUnavailableException(String message) { this(message, true); }

    /** {@code charged} es si Gemini llegó a responder, y por tanto a cobrar, aunque no sirviera. */
    public AiUnavailableException(String message, boolean charged) {
        super(message);
        this.charged = charged;
    }

    public boolean isCharged() { return charged; }
}
