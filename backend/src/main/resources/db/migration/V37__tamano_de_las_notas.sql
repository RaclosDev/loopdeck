SET LOCAL lock_timeout = '5s';

-- Lo que ocupa de verdad el texto de cada nota. pg_column_size da lo que mide comprimida en la tabla, y una nota
-- repetitiva de 1,4 MB medía unos KB: se saltaba los topes y llenaba la memoria del servidor al leerla.
-- La calcula PostgreSQL, así que la versión anterior de la aplicación sigue guardando notas sin saber que existe.
-- Reescribe la tabla una vez (unos segundos por cada 100 MB) y mientras tanto nadie lee ni escribe notas.
ALTER TABLE notes ADD COLUMN content_bytes INTEGER GENERATED ALWAYS AS (octet_length(fields_json::text)) STORED;
