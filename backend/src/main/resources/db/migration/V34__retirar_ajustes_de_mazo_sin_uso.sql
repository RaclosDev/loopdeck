-- deck_presets viene del esquema inicial y ninguna versión publicada la lee ni la escribe: los ajustes de estudio
-- son fijos. La columna decks.preset_id se queda, sin uso, porque la versión anterior la incluye en sus consultas y
-- puede seguir en marcha durante el despliegue o tras volver atrás; se podrá borrar en una versión posterior.
ALTER TABLE decks DROP CONSTRAINT IF EXISTS decks_preset_id_fkey;
UPDATE decks SET preset_id = NULL WHERE preset_id IS NOT NULL;
DROP TABLE deck_presets;
