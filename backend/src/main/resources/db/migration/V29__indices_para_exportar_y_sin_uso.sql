-- La exportación recorre las tarjetas de cada mazo y las notas de cada usuario por páginas, en orden
-- de id. Sin un índice que empiece por el mazo (o el usuario) y siga por el id, cada página recorría
-- la clave primaria entera descartando las filas de todos los demás.
CREATE INDEX idx_cards_deck_id ON cards(deck_id, id);
CREATE INDEX idx_notes_user_id ON notes(user_id, id);

-- Quedan cubiertos por los dos anteriores, que empiezan por la misma columna.
DROP INDEX IF EXISTS idx_cards_deck;
DROP INDEX IF EXISTS idx_notes_user;

-- Ninguna consulta de la aplicación filtra por estado, vencimiento o fecha de repaso sin acotar antes
-- por mazo o por tarjeta: estos tres índices no se leían nunca y cada repaso los actualizaba.
DROP INDEX IF EXISTS idx_cards_state;
DROP INDEX IF EXISTS idx_cards_due;
DROP INDEX IF EXISTS idx_reviews_date;
