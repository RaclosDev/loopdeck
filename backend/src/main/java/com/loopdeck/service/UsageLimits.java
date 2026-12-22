package com.loopdeck.service;

import com.loopdeck.exception.ConflictException;
import com.loopdeck.exception.RejectedInputException;

import java.nio.charset.StandardCharsets;

/**
 * Topes de uso por cuenta, para que una sola no pueda llenar la base de datos. Son holgados: ninguna persona
 * que estudia de verdad los toca. Se comprueban justo antes de crear y con la cuenta bloqueada
 * ({@code DeckRepository.lockAccountContent}), para que varias peticiones a la vez no se pasen.
 *
 * <p>Tamaños: la app reduce cada foto a 800 px y calidad 0,7, unos 100-200 KB ya en base64. Una nota admite así
 * entre 7 y 15 fotos y una cuenta más de 500, y 20.000 notas de solo texto ocupan unos 10 MB. Quien ya supere un
 * tope conserva todo y puede borrar y editar: solo se rechaza lo que añade más.
 */
final class UsageLimits {
    private static final int MB = 1024 * 1024;

    static final int MAX_DECKS = 1_000;
    static final int MAX_NOTES = 100_000;
    static final long MAX_DOCUMENT_BYTES_TOTAL = 100L * MB;
    /** Tarjetas de todas las notas: cada una puede dar hasta 100, y sin tope unas pocas importaciones llenarían la base. */
    static final int MAX_CARDS = 200_000;
    /** Contenido de todas las notas de la cuenta, sin comprimir. */
    static final long MAX_NOTE_BYTES_TOTAL = 100L * MB;
    /** Contenido de una nota. Cabe en el cuerpo máximo de una petición (2 MB), para que siempre se pueda volver a editar. */
    static final int MAX_NOTE_BYTES = 3 * MB / 2;
    /** Con la cuenta llena, una nota de texto puede seguir creciendo hasta este tamaño, para poder corregirla… */
    static final int EDITABLE_NOTE_BYTES = 20_000;
    /** …mientras entre todas no pasen del tope en más de esto. */
    static final long EDITING_MARGIN_BYTES = 10L * MB;
    static final int MAX_DESCRIPTION_CHARS = 5_000;

    private UsageLimits() {}

    static int bytes(String text) {
        return text == null ? 0 : text.getBytes(StandardCharsets.UTF_8).length;
    }

    static void checkDecks(long current) {
        if (current >= MAX_DECKS) {
            throw new ConflictException("Has alcanzado el máximo de " + MAX_DECKS + " mazos. Borra alguno para crear otro");
        }
    }

    static void checkNotes(long current, int adding) {
        if (current + adding > MAX_NOTES) {
            throw new ConflictException("Has alcanzado el máximo de " + MAX_NOTES + " notas. Borra alguna para añadir más");
        }
    }

    /** {@code previous} es lo que ocupaba la nota antes de editarla (0 al crearla): una que ya se pasaba puede quedarse igual. */
    static void checkNoteSize(int bytes, int previous) {
        if (bytes > Math.max(MAX_NOTE_BYTES, previous)) {
            throw new RejectedInputException("La nota ocupa demasiado. Quita alguna imagen o repártela en varias");
        }
    }

    static void checkNoteBytes(long current, long adding) {
        if (current + adding > MAX_NOTE_BYTES_TOTAL) {
            throw new ConflictException("Tus notas ocupan el máximo de " + MAX_NOTE_BYTES_TOTAL / MB
                    + " MB. Borra alguna imagen o nota para añadir más");
        }
    }

    /** {@code size} es lo que pasa a ocupar la nota y {@code growth}, lo que crece. */
    static void checkEditedBytes(long current, long growth, int size) {
        checkNoteBytes(size <= EDITABLE_NOTE_BYTES ? current - EDITING_MARGIN_BYTES : current, growth);
    }

    static void checkCards(long current, long adding) {
        if (current + adding > MAX_CARDS) {
            throw new ConflictException("Has alcanzado el máximo de " + MAX_CARDS + " tarjetas. Borra alguna nota para añadir más");
        }
    }

    static void checkDescription(String description, String previous) {
        int allowed = Math.max(MAX_DESCRIPTION_CHARS, previous == null ? 0 : previous.length());
        if (description != null && description.length() > allowed) {
            throw new RejectedInputException("La descripción es demasiado larga: como máximo " + MAX_DESCRIPTION_CHARS + " caracteres");
        }
    }

    static void checkDocumentBytes(long currentWithoutThisDeck, long adding) {
        if (currentWithoutThisDeck + adding > MAX_DOCUMENT_BYTES_TOTAL) {
            throw new ConflictException("Has alcanzado el máximo de " + (MAX_DOCUMENT_BYTES_TOTAL / MB)
                    + " MB en documentos. Borra alguno para subir otro");
        }
    }
}
