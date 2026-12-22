-- Renovar la sesión decide por uso y no solo por reloj: si la respuesta con el token nuevo se perdió (nadie ha
-- usado ese sucesor), se anula y se emite otro; si ya se usó, repetir el antiguo sigue siendo un robo.
-- Columnas opcionales: el código anterior las ignora y sus tokens (sin parent_id) se tratan como hasta ahora.
ALTER TABLE refresh_tokens
    -- Token del que salió este al rotar; nulo en el primero de la sesión.
    ADD COLUMN parent_id BIGINT,
    -- Cuándo se anuló por darse su respuesta por perdida. Si después aparece, es que alguien sí lo recibió.
    ADD COLUMN superseded_at TIMESTAMP;
