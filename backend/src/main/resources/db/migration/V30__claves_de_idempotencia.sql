-- Acciones de crear (nota, mazo, plantilla) ya hechas con una clave Idempotency-Key: si se pierde la
-- respuesta y la app repite la petición, se devuelve lo que ya se creó en vez de duplicarlo.
-- Se purgan pasados 30 días. Tabla nueva: no afecta al código anterior.
CREATE TABLE idempotency_keys (
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    request_key VARCHAR(36) NOT NULL,
    action VARCHAR(20) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    -- Sin clave ajena a propósito: si lo creado se borra después, repetir la petición no debe recrearlo.
    resource_id VARCHAR(36),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, request_key)
);
CREATE INDEX idx_idempotency_keys_created ON idempotency_keys (created_at);
