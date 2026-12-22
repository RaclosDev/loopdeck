/** Añade lo escrito a las etiquetas, separándolo por comas y sin repetir. «c++» y «derecho civil» valen. */
export function addTags(tags: string[], written: string): string[] {
  const added = written.split(',').map((tag) =>
    tag
      .trim()
      .toLowerCase()
      .normalize('NFC')
      .replace(/^#+|\p{Cc}/gu, '')
      .replace(/\s+/g, ' ')
      .trim(),
  );
  return [...new Set([...tags, ...added.filter(Boolean)])];
}

/** Las etiquetas guardadas en una nota, tal como están. */
export const tagList = (tags?: string | null): string[] =>
  (tags ?? '')
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);

/** Lo escrito al editar: las que ya tenía la nota se respetan (pueden llevar espacios o mayúsculas). */
export function editedTags(original: string | null | undefined, written: string): string {
  const kept = tagList(original);
  return tagList(written)
    .reduce<string[]>(
      (tags, tag) => (kept.includes(tag) ? [...new Set([...tags, tag])] : addTags(tags, tag)),
      [],
    )
    .join(',');
}
