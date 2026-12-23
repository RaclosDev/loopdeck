package com.loopdeck.exception;

import jakarta.validation.ConstraintViolation;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.MethodArgumentNotValidException;

import java.util.HashMap;
import java.util.Map;

@ControllerAdvice
public class GlobalExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<?> handleValidationExceptions(MethodArgumentNotValidException ex) {
        // Los mensajes escritos en la propia validación se enseñan; los de la librería son una clave entre llaves.
        String message = ex.getBindingResult().getFieldErrors().stream()
            .filter(error -> error.contains(ConstraintViolation.class)
                && !error.unwrap(ConstraintViolation.class).getMessageTemplate().startsWith("{"))
            .map(org.springframework.validation.FieldError::getDefaultMessage)
            .findFirst().orElse("Revisa los campos de la solicitud");
        return buildErrorResponse(message, HttpStatus.BAD_REQUEST);
    }

    /** Lo mismo para las reglas puestas en el propio parámetro, como el tamaño de una lista. */
    @ExceptionHandler(org.springframework.web.method.annotation.HandlerMethodValidationException.class)
    public ResponseEntity<?> handleParameterValidation(org.springframework.web.method.annotation.HandlerMethodValidationException ex) {
        return buildErrorResponse("Revisa los campos de la solicitud", HttpStatus.BAD_REQUEST);
    }

    @ExceptionHandler(SecurityException.class)
    public ResponseEntity<?> handleSecurityException(SecurityException ex) {
        log.warn("Security exception: {}", ex.getMessage());
        return buildErrorResponse("No tienes acceso a este recurso", HttpStatus.FORBIDDEN);
    }

    @ExceptionHandler(ReauthenticationException.class)
    public ResponseEntity<?> handleReauthentication(ReauthenticationException ex) {
        return buildErrorResponse(ex.getMessage(), HttpStatus.FORBIDDEN);
    }

    @ExceptionHandler(TokenRefreshException.class)
    public ResponseEntity<?> handleTokenRefreshException(TokenRefreshException ex) {
        log.warn("Refresh token error: {}", ex.getMessage());
        return buildErrorResponse("La sesión ha caducado. Inicia sesión de nuevo", HttpStatus.UNAUTHORIZED);
    }

    @ExceptionHandler(InvalidResetTokenException.class)
    public ResponseEntity<?> handleInvalidResetToken(InvalidResetTokenException ex) {
        return buildErrorResponse("El enlace ha caducado o ya se ha usado. Pide uno nuevo", HttpStatus.BAD_REQUEST);
    }

    @ExceptionHandler(InvalidInputException.class)
    public ResponseEntity<?> handleInvalidInputException(InvalidInputException ex) {
        log.warn("Invalid input: {}", ex.getMessage());
        return buildErrorResponse("La solicitud contiene datos no válidos", HttpStatus.BAD_REQUEST);
    }

    @ExceptionHandler(MissingContentException.class)
    public ResponseEntity<?> handleMissingContent(MissingContentException ex) {
        return buildErrorResponse(ex.getMessage(), HttpStatus.NOT_FOUND);
    }

    @ExceptionHandler(RejectedInputException.class)
    public ResponseEntity<?> handleRejectedInput(RejectedInputException ex) {
        return buildErrorResponse(ex.getMessage(), HttpStatus.BAD_REQUEST);
    }

    @ExceptionHandler({org.springframework.http.converter.HttpMessageNotReadableException.class,
        org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
        org.springframework.web.bind.MissingServletRequestParameterException.class,
        org.springframework.web.multipart.support.MissingServletRequestPartException.class})
    public ResponseEntity<?> handleMalformedRequest(Exception ex) {
        for (Throwable cause = ex; cause != null; cause = cause.getCause()) {
            if (cause instanceof com.loopdeck.config.RequestBodyLimitFilter.BodyTooLargeException) {
                return buildErrorResponse("La petición es demasiado grande", HttpStatus.PAYLOAD_TOO_LARGE);
            }
        }
        return buildErrorResponse("La solicitud contiene datos no válidos", HttpStatus.BAD_REQUEST);
    }
    
    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<?> handleIllegalArgumentException(IllegalArgumentException ex) {
        log.warn("Illegal argument: {}", ex.getMessage());
        return buildErrorResponse("La solicitud contiene datos no válidos", HttpStatus.BAD_REQUEST);
    }

    @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class)
    public ResponseEntity<?> handleOversizedDocument(org.springframework.web.multipart.MaxUploadSizeExceededException ex) {
        return buildErrorResponse("El archivo supera el límite de 15 MB", HttpStatus.PAYLOAD_TOO_LARGE);
    }

    @ExceptionHandler(AiUnavailableException.class)
    public ResponseEntity<?> handleAiUnavailable(AiUnavailableException ex) {
        log.warn("AI unavailable: {}", ex.getMessage());
        return buildErrorResponse("La IA no ha podido responder. Inténtalo de nuevo en un momento", HttpStatus.SERVICE_UNAVAILABLE);
    }

    @ExceptionHandler(TooManyRequestsException.class)
    public ResponseEntity<?> handleTooManyRequests(TooManyRequestsException ex) {
        return buildErrorResponse(ex.getMessage(), HttpStatus.TOO_MANY_REQUESTS);
    }

    @ExceptionHandler(ConflictException.class)
    public ResponseEntity<?> handleConflict(ConflictException ex) { return buildErrorResponse(ex.getMessage(), HttpStatus.CONFLICT); }

    @ExceptionHandler(org.springframework.dao.OptimisticLockingFailureException.class)
    public ResponseEntity<?> handleOptimisticLock(org.springframework.dao.OptimisticLockingFailureException ex) {
        return buildErrorResponse("Los datos han cambiado mientras los editabas; recarga e inténtalo de nuevo", HttpStatus.CONFLICT);
    }

    @ExceptionHandler(org.springframework.web.HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<?> handleMethodNotSupported(org.springframework.web.HttpRequestMethodNotSupportedException ex) {
        ResponseEntity.BodyBuilder response = ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED)
            .contentType(org.springframework.http.MediaType.APPLICATION_JSON);
        if (ex.getSupportedHttpMethods() != null && !ex.getSupportedHttpMethods().isEmpty()) {
            response.allow(ex.getSupportedHttpMethods().toArray(new org.springframework.http.HttpMethod[0]));
        }
        return response.body(Map.of("error", "Método no permitido"));
    }

    @ExceptionHandler(org.springframework.web.HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<?> handleUnsupportedMediaType(org.springframework.web.HttpMediaTypeNotSupportedException ex) {
        return jsonError("Tipo de contenido no admitido", HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    }

    @ExceptionHandler(org.springframework.web.HttpMediaTypeNotAcceptableException.class)
    public ResponseEntity<?> handleNotAcceptable(org.springframework.web.HttpMediaTypeNotAcceptableException ex) {
        return jsonError("Formato de respuesta no disponible", HttpStatus.NOT_ACCEPTABLE);
    }

    /**
     * Fallos pasajeros de la base de datos (bloqueos, interbloqueos, sin conexión): 503, que la app reintenta. El 409
     * queda para los conflictos reales, porque ante él descarta lo que iba a guardar.
     */
    @ExceptionHandler({org.springframework.dao.PessimisticLockingFailureException.class,
        org.springframework.dao.TransientDataAccessResourceException.class,
        org.springframework.dao.QueryTimeoutException.class,
        org.springframework.dao.DataAccessResourceFailureException.class,
        org.springframework.transaction.CannotCreateTransactionException.class,
        jakarta.persistence.PessimisticLockException.class,
        jakarta.persistence.LockTimeoutException.class,
        org.hibernate.exception.LockAcquisitionException.class})
    public ResponseEntity<?> handleTransientDatabaseFailure(Exception ex) {
        log.warn("Fallo pasajero de la base de datos: {}: {}", ex.getClass().getSimpleName(), ex.getMessage());
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
            .header(org.springframework.http.HttpHeaders.RETRY_AFTER, "2")
            .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
            .body(Map.of("error", "El servidor está ocupado; inténtalo de nuevo en un momento"));
    }

    @ExceptionHandler(org.springframework.dao.DataIntegrityViolationException.class)
    public ResponseEntity<?> handleDataConflict(org.springframework.dao.DataIntegrityViolationException ex) {
        // Clase 22 de SQL: el dato en sí no vale, como un carácter nulo (U+0000), que PostgreSQL no guarda en un texto.
        if (ex.getMostSpecificCause() instanceof java.sql.SQLException sql && sql.getSQLState() != null && sql.getSQLState().startsWith("22")) {
            return buildErrorResponse("La solicitud contiene datos no válidos", HttpStatus.BAD_REQUEST);
        }
        return buildErrorResponse("La operación entra en conflicto con los datos actuales", HttpStatus.CONFLICT);
    }

    @ExceptionHandler(org.springframework.web.servlet.resource.NoResourceFoundException.class)
    public ResponseEntity<?> handleNoResource(org.springframework.web.servlet.resource.NoResourceFoundException ex,
                                              jakarta.servlet.http.HttpServletRequest request) {
        // Quien abre en el navegador una dirección que no existe recibe la app, que lo lleva a la portada, con un 404.
        String path = request.getRequestURI(), accept = request.getHeader(org.springframework.http.HttpHeaders.ACCEPT);
        if (accept != null && accept.contains("text/html") && !path.startsWith("/api/") && !path.matches(".*\\.[a-zA-Z0-9]+$")
                && com.loopdeck.config.WebConfig.INDEX.exists()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .contentType(new org.springframework.http.MediaType("text", "html", java.nio.charset.StandardCharsets.UTF_8))
                .body(com.loopdeck.config.WebConfig.INDEX);
        }
        return buildErrorResponse("No encontrado", HttpStatus.NOT_FOUND);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<?> handleGlobalException(Exception ex) {
        // Quien pidió esto ha cerrado la conexión: no es un fallo del servidor y no queda a quién responder.
        if (org.springframework.web.util.DisconnectedClientHelper.isClientDisconnectedException(ex)) {
            log.debug("El cliente ha cortado la conexión");
            return null;
        }
        log.error("Unhandled exception occurred", ex);
        return buildErrorResponse("Internal server error", HttpStatus.INTERNAL_SERVER_ERROR);
    }

    private ResponseEntity<?> jsonError(String message, HttpStatus status) {
        return ResponseEntity.status(status).contentType(org.springframework.http.MediaType.APPLICATION_JSON)
            .body(Map.of("error", message));
    }

    private ResponseEntity<?> buildErrorResponse(String message, HttpStatus status) {
        Map<String, String> body = new HashMap<>();
        body.put("error", message);
        return ResponseEntity.status(status).body(body);
    }
}
