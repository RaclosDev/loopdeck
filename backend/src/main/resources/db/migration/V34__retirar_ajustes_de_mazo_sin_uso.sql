-- deck_presets viene del esquema inicial y ninguna versión publicada la lee ni la escribe: los ajustes de estudio
-- son fijos. La columna decks.preset_id se queda, sin uso, porque la versión anterior la incluye en sus consultas y
-- puede seguir en marcha durante el despliegue o tras volver atrás; se podrá borrar en una versión posterior.
-- Solo se borra si está vacía: si alguien guardó algo a mano, se conserva todo como estaba.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM deck_presets) THEN
        ALTER TABLE decks DROP CONSTRAINT IF EXISTS decks_preset_id_fkey;
        DROP TABLE deck_presets;
    END IF;
END $$;
