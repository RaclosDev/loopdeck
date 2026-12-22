package com.loopdeck.exception;

/** Lo que se quería cambiar ya no existe (se borró desde otro sitio): 404, y la app lo quita de la lista. */
public class MissingContentException extends RuntimeException {
    public MissingContentException(String message) { super(message); }
}
