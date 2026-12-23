package com.loopdeck.service;

import com.loopdeck.model.Card;
import com.loopdeck.model.Deck;
import com.loopdeck.model.Note;
import com.loopdeck.model.Review;
import com.loopdeck.model.User;
import com.loopdeck.exception.InvalidInputException;
import com.loopdeck.exception.TooManyRequestsException;
import com.loopdeck.security.ClosedAccounts;
import com.loopdeck.security.SlidingWindowLimiter;
import com.loopdeck.repository.CardRepository;
import com.loopdeck.repository.DeckDocumentRepository;
import com.loopdeck.repository.DeckRepository;
import com.loopdeck.repository.NoteRepository;
import com.loopdeck.repository.PasskeyRepository;
import com.loopdeck.repository.ReviewRepository;
import com.loopdeck.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import jakarta.persistence.EntityManager;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.JsonGenerator;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

/** Derechos sobre los datos personales: descargar todo lo que hay de un usuario y borrar su cuenta. */
@Service
public class AccountService {
    private static final Logger log = LoggerFactory.getLogger(AccountService.class);
    /** Postgres admite como mucho 32767 parámetros por consulta. */
    private static final int ID_CHUNK = 1000;
    /** Filas por página al escribir la descarga. */
    static final int PAGE_SIZE = 500;
    /** Contenido de notas que se lee de una vez al escribir la descarga. */
    static final int PAGE_BYTES = 4 * 1024 * 1024;
    /** De una en una: cada descarga lee megas de notas y documentos de hasta 15 MB. Las demás esperan su turno. */
    static final int MAX_SIMULTANEOUS_EXPORTS = 1;
    static final int EXPORT_WAIT_SECONDS = 5;
    static final int EXPORTS_PER_HOUR = 10;
    private final Semaphore exportSlots = new Semaphore(MAX_SIMULTANEOUS_EXPORTS, true);
    private final SlidingWindowLimiter exportPace = new SlidingWindowLimiter(60 * 60_000L);

    private final UserRepository userRepository;
    private final DeckRepository deckRepository;
    private final NoteRepository noteRepository;
    private final CardRepository cardRepository;
    private final ReviewRepository reviewRepository;
    private final DeckDocumentRepository deckDocumentRepository;
    private final PasskeyRepository passkeyRepository;
    private final AiReports aiReports;
    private final RefreshTokenService refreshTokenService;
    private final ObjectMapper objectMapper;
    private final PlatformTransactionManager transactionManager;
    private final EntityManager entityManager;
    private final JdbcTemplate jdbc;
    private final SiblingBurying siblings;
    private final ApplicationEventPublisher events;

    public AccountService(UserRepository userRepository, DeckRepository deckRepository, NoteRepository noteRepository,
                          CardRepository cardRepository, ReviewRepository reviewRepository,
                          DeckDocumentRepository deckDocumentRepository, PasskeyRepository passkeyRepository, AiReports aiReports, RefreshTokenService refreshTokenService,
                          ObjectMapper objectMapper, PlatformTransactionManager transactionManager,
                          EntityManager entityManager, JdbcTemplate jdbc, SiblingBurying siblings,
                          ApplicationEventPublisher events) {
        this.userRepository = userRepository;
        this.deckRepository = deckRepository;
        this.noteRepository = noteRepository;
        this.cardRepository = cardRepository;
        this.reviewRepository = reviewRepository;
        this.deckDocumentRepository = deckDocumentRepository;
        this.passkeyRepository = passkeyRepository;
        this.aiReports = aiReports;
        this.refreshTokenService = refreshTokenService;
        this.objectMapper = objectMapper;
        this.transactionManager = transactionManager;
        this.entityManager = entityManager;
        this.jdbc = jdbc;
        this.siblings = siblings;
        this.events = events;
    }

    public record AccountInfo(String id, String email, String name, boolean googleLinked, boolean hasPassword, Instant createdAt,
                              Integer androidAppVersion, Instant androidAppSeenAt, String timeZone) {}
    /** Un documento con su archivo, que se escribe en base64. */
    public record DocumentCopy(String deckId, String fileName, String contentType, byte[] data) {}
    /** Lo que identifica una llave para su dueño; la clave pública no le sirve de nada fuera de aquí. */
    public record PasskeyInfo(String name, Instant createdAt, Instant lastUsedAt) {}

    /**
     * Apunta en la cuenta con qué versión de la app de Android de Google Play se ha abierto por última vez:
     * así se sabe quién la tiene instalada y quién no la ha actualizado.
     */
    @Transactional
    public void recordAndroidAppVersion(String userId, int version) {
        userRepository.recordAndroidAppVersion(userId, version, Instant.now());
    }

    /**
     * Guarda la zona horaria (nombre IANA) en la que se cuentan los días de estudio de la cuenta. La app la manda cada
     * vez que se abre: si es la que ya tenía, no se escribe nada.
     *
     * @return si ha cambiado
     */
    @Transactional
    public boolean setTimeZone(String userId, String timeZone) {
        if (!StudyCalendars.isZone(timeZone)) throw new InvalidInputException("Zona horaria desconocida");
        if (userRepository.findTimeZone(userId).filter(timeZone::equals).isPresent()) return false;
        userRepository.updateTimeZone(userId, timeZone);
        siblings.zoneChanged(userId);
        return true;
    }

    /** Falla con {@link IllegalArgumentException} si la cuenta no existe. Se llama antes de empezar a escribir. */
    @Transactional(readOnly = true)
    public void requireAccount(String userId) {
        if (!userRepository.existsById(userId)) throw new IllegalArgumentException("User not found");
    }

    /**
     * Escribe la descarga en {@code out} como JSON, por páginas de {@value #PAGE_SIZE} filas (en las notas, de unos 4 MB) y con una
     * instantánea coherente de la base de datos (una transacción de solo lectura con aislamiento repetible), de
     * modo que la memoria usada no crece con el tamaño de la cuenta. {@code out} debe ser rápido (un archivo, no la
     * red de quien descarga): mientras se escribe se retiene una conexión. Lanza 429 si ya hay demasiadas a la vez.
     */
    public void exportTo(String userId, OutputStream out) throws IOException {
        if (!takeExportSlot()) {
            throw new TooManyRequestsException("Hay otras descargas preparándose. Inténtalo de nuevo en un minuto");
        }
        try {
            if (!exportPace.tryAcquire(userId, EXPORTS_PER_HOUR, System.currentTimeMillis())) {
                throw new TooManyRequestsException("Ya has descargado tus datos varias veces. Inténtalo de nuevo más tarde");
            }
            exportTo(userId, out, PAGE_SIZE);
        } finally {
            exportSlots.release();
        }
    }

    private boolean takeExportSlot() {
        try {
            return exportSlots.tryAcquire(EXPORT_WAIT_SECONDS, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    void exportTo(String userId, OutputStream out, int pageSize) throws IOException {
        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        tx.setReadOnly(true);
        tx.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
        try {
            tx.executeWithoutResult(status -> {
                try {
                    writeExport(userId, out, pageSize);
                } catch (IOException e) {
                    throw new UncheckedIOException(e);
                }
            });
        } catch (UncheckedIOException e) {
            throw e.getCause();
        }
    }

    private void writeExport(String userId, OutputStream out, int pageSize) throws IOException {
        User user = userRepository.findById(userId).orElseThrow(() -> new IllegalArgumentException("User not found"));
        List<Deck> decks = deckRepository.findByUserIdOrderByNameAsc(userId);
        List<String> deckIds = decks.stream().map(Deck::getId).toList();
        AccountInfo account = new AccountInfo(user.getId(), user.getEmail(), user.getName(),
                user.getGoogleId() != null, user.getPasswordHash() != null, user.getCreatedAt(),
                user.getAndroidAppVersion(), user.getAndroidAppSeenAt(), user.getTimeZone());

        try (JsonGenerator json = objectMapper.createGenerator(out)) {
            json.writeStartObject();
            json.writeName("exportedAt");
            objectMapper.writeValue(json, Instant.now());
            json.writeName("account");
            objectMapper.writeValue(json, account);
            json.writeName("decks");
            objectMapper.writeValue(json, decks);

            json.writeName("documents");
            json.writeStartArray();
            for (int i = 0; i < deckIds.size(); i += ID_CHUNK) {
                for (String deckId : deckDocumentRepository.findDeckIdsWithDocument(deckIds.subList(i, Math.min(i + ID_CHUNK, deckIds.size())))) {
                    // De uno en uno: cada archivo puede ocupar 15 MB en memoria.
                    var document = deckDocumentRepository.findById(deckId).orElseThrow();
                    objectMapper.writeValue(json, new DocumentCopy(deckId, document.getFileName(), document.getContentType(), document.getFileData()));
                    entityManager.clear();
                }
            }
            json.writeEndArray();

            json.writeName("passkeys");
            json.writeStartArray();
            for (var passkey : passkeyRepository.findByUserIdOrderByCreatedAtAsc(userId)) {
                objectMapper.writeValue(json, new PasskeyInfo(passkey.getName(), passkey.getCreatedAt(), passkey.getLastUsedAt()));
            }
            json.writeEndArray();

            json.writeName("aiReports");
            objectMapper.writeValue(json, aiReports.of(userId));

            json.writeName("notes");
            json.writeStartArray();
            String after = "";
            List<NoteContents.Sized> sizes;
            while (!(sizes = jdbc.query("SELECT id, content_bytes FROM notes WHERE user_id = ? AND id > ? ORDER BY id LIMIT ?",
                    NoteQueryService.SIZED, userId, after, pageSize)).isEmpty()) {
                for (var groups = NoteContents.groups(sizes, PAGE_BYTES); groups.hasNext(); ) {
                    var ids = groups.next().stream().map(NoteContents.Sized::id).toList();
                    for (Note note : noteRepository.findByIdInOrderByIdAsc(ids)) objectMapper.writeValue(json, note);
                    entityManager.clear();
                }
                after = sizes.get(sizes.size() - 1).id();
            }
            json.writeEndArray();

            json.writeName("cards");
            json.writeStartArray();
            for (String deckId : deckIds) {
                after = "";
                List<Card> cards;
                while (!(cards = cardRepository.findByDeckIdAndIdGreaterThanOrderByIdAsc(deckId, after, Pageable.ofSize(pageSize))).isEmpty()) {
                    for (Card card : cards) objectMapper.writeValue(json, card);
                    after = cards.get(cards.size() - 1).getId();
                    entityManager.clear();
                }
            }
            json.writeEndArray();

            json.writeName("reviews");
            json.writeStartArray();
            for (String deckId : deckIds) {
                after = "";
                List<String> cardIds;
                while (!(cardIds = cardRepository.findIdsByDeckIdAfter(deckId, after, Pageable.ofSize(pageSize))).isEmpty()) {
                    for (Review review : reviewRepository.findByCardIdInOrderByReviewedAtAsc(cardIds)) {
                        objectMapper.writeValue(json, review);
                    }
                    after = cardIds.get(cardIds.size() - 1);
                    entityManager.clear();
                }
            }
            json.writeEndArray();
            json.writeEndObject();
        }
    }

    /** Borra la cuenta y, en cascada desde la base de datos, sus mazos, notas, tarjetas, repasos y documentos. */
    @Transactional
    public void delete(String userId) {
        refreshTokenService.deleteByUserId(userId);
        userRepository.findById(userId).ifPresent(userRepository::delete);
        events.publishEvent(new ClosedAccounts.AccountClosed(userId));
        log.info("Cuenta eliminada a petición del usuario");
    }
}
