package com.loopdeck.model;

/** Un documento sin su contenido. {@code version} cambia cada vez que se sube otro archivo. */
public interface DeckDocumentInfo {
    String getFileName();
    String getContentType();
    long getSize();
    String getVersion();
}
