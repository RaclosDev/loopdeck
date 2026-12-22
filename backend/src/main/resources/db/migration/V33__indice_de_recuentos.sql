-- Los recuentos por mazo se piden al abrir la app, al preparar el estudio y con cada tanda. Leían de la tabla
-- todas las tarjetas de los mazos y las ordenaban para contar notas distintas. Con este índice, que lleva todo lo
-- que se consulta, no se toca la tabla ni se ordena. Medido con 210.000 tarjetas: cuenta de 37.000, de 270 a 30 ms;
-- cuenta de 4.400, de 26 a 3 ms; mazo de 22.000, de 95 a 8 ms.
-- Crearlo detiene las escrituras en cards mientras dura (menos de un segundo con ese volumen).
CREATE INDEX idx_cards_deck_counts ON cards(deck_id, note_id)
    INCLUDE (state, due, interval_days, suspended, buried);

-- A cambio, dos menos que mantener: los cubren uq_cards_note_ordinal (note_id, card_ordinal) e
-- idx_notes_deck_page (deck_id, created_at, id), que empiezan por la misma columna.
DROP INDEX IF EXISTS idx_cards_note;
DROP INDEX IF EXISTS idx_notes_deck;
