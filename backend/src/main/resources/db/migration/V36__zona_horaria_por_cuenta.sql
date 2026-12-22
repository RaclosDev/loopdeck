SET LOCAL lock_timeout = '5s';

-- Zona horaria del día de estudio de la cuenta (nombre IANA, como America/Mexico_City). Nula, la del servidor.
ALTER TABLE users ADD COLUMN time_zone VARCHAR(64);
