package com.loopdeck.service;

import com.loopdeck.exception.TooManyRequestsException;
import com.loopdeck.model.DeckDocument;
import com.loopdeck.model.DeckDocumentInfo;
import com.loopdeck.repository.DeckDocumentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartFile;

import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

/** Documento de apoyo de un mazo: validación del archivo y acceso solo para el dueño del mazo. */
@Service
public class DeckDocumentService {

    static final long MAX_DOCUMENT_BYTES = 15L * 1024 * 1024;
    /** Subidas que se guardan a la vez: cada una tiene el archivo entero en memoria. */
    public static final int MAX_SIMULTANEOUS_UPLOADS = 2;
    private static final int UPLOAD_WAIT_SECONDS = 10;
    /** Lo que ocupa en memoria una descarga, por grande que sea el archivo o lenta la conexión. */
    static final int DOWNLOAD_CHUNK_BYTES = 512 * 1024;
    private static final int READ_BYTES = 64 * 1024;
    private static final Map<String, String> DOCUMENT_TYPES = Map.of(
        "docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "pdf", "application/pdf", "txt", "text/plain", "md", "text/markdown");

    private final DeckService decks;
    private final DeckDocumentRepository documents;
    private final Semaphore uploadSlots = new Semaphore(MAX_SIMULTANEOUS_UPLOADS, true);

    private final TransactionTemplate transactions;

    public DeckDocumentService(DeckService decks, DeckDocumentRepository documents, TransactionTemplate transactions) {
        this.transactions = transactions;
        this.decks = decks;
        this.documents = documents;
    }

    public void store(String userId, String deckId, MultipartFile file) {
        decks.verifyOwnership(userId, deckId);

        if (file.isEmpty()) throw new IllegalArgumentException("El archivo está vacío");
        if (file.getSize() > MAX_DOCUMENT_BYTES) throw new MaxUploadSizeExceededException(MAX_DOCUMENT_BYTES);
        String originalName = file.getOriginalFilename();
        if (originalName == null) throw new IllegalArgumentException("El archivo debe tener un nombre");
        StringBuilder safeName = new StringBuilder();
        for (char character : originalName.toCharArray()) {
            boolean unsafe = Character.isISOControl(character) || character == '\\' || character == '/' || character == '"';
            safeName.append(unsafe ? '_' : character);
        }
        String fileName = safeName.toString().strip();
        if (fileName.length() > 255) throw new IllegalArgumentException("El nombre del archivo es demasiado largo");
        String extension = fileName.substring(fileName.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        String contentType = DOCUMENT_TYPES.get(extension);
        if (contentType == null) throw new IllegalArgumentException("Formato de archivo no permitido");

        takeUploadSlot();
        try {
            var document = new DeckDocument(deckId, read(file), fileName, contentType);
            transactions.executeWithoutResult(status -> {
                decks.lockAccountContent(userId);
                UsageLimits.checkDocumentBytes(documents.sumBytesByUserExcludingDeck(userId, deckId), file.getSize());
                documents.save(document);
            });
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo leer el documento subido", e);
        } finally {
            uploadSlots.release();
        }
    }

    private void takeUploadSlot() {
        try {
            if (uploadSlots.tryAcquire(UPLOAD_WAIT_SECONDS, TimeUnit.SECONDS)) return;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        throw new TooManyRequestsException("Se están guardando otros documentos. Inténtalo de nuevo en un minuto");
    }

    /**
     * Lee el archivo a trozos. {@code getBytes()} lo pide de una vez, y Java reserva y retiene por cada hilo un
     * búfer del tamaño del archivo fuera de la memoria normal: a la segunda o tercera subida ya no cabe otro.
     */
    private static byte[] read(MultipartFile file) throws IOException {
        byte[] data = new byte[Math.toIntExact(file.getSize())];
        try (InputStream in = file.getInputStream()) {
            for (int offset = 0; offset < data.length; ) {
                int count = in.read(data, offset, Math.min(READ_BYTES, data.length - offset));
                if (count < 0) throw new EOFException("El archivo ha llegado incompleto");
                offset += count;
            }
        }
        return data;
    }

    public Optional<DeckDocumentInfo> find(String userId, String deckId) {
        decks.verifyOwnership(userId, deckId);
        return documents.findInfo(deckId);
    }

    /**
     * Escribe el archivo a trozos, sin retener una conexión a la base mientras lo recibe quien descarga. Si a mitad
     * se sube otro o se borra, corta la descarga en vez de mezclar los dos. Antes hay que llamar a {@link #find}.
     */
    public void write(String deckId, DeckDocumentInfo file, OutputStream out) throws IOException {
        for (long offset = 0; offset < file.getSize(); offset += DOWNLOAD_CHUNK_BYTES) {
            byte[] chunk = documents.readChunk(deckId, file.getVersion(), Math.toIntExact(offset + 1), DOWNLOAD_CHUNK_BYTES);
            if (chunk == null) throw new EOFException("El documento ha cambiado durante la descarga");
            out.write(chunk);
        }
    }

    public void delete(String userId, String deckId) {
        decks.verifyOwnership(userId, deckId);
        transactions.executeWithoutResult(status -> documents.deleteByDeckId(deckId));
    }

    public boolean exists(String userId, String deckId) {
        decks.verifyOwnership(userId, deckId);
        return documents.existsById(deckId);
    }
}
