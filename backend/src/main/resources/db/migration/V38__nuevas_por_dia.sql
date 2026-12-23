-- Cuántas tarjetas nuevas salen al día en un mazo. Nulo, sin límite: es lo que tienen todos los que ya existen.
-- Las que se han empezado hoy se cuentan en el historial de repasos, así que no hay ningún contador que cuadrar.
ALTER TABLE decks ADD COLUMN new_per_day INT CHECK (new_per_day BETWEEN 1 AND 999);
