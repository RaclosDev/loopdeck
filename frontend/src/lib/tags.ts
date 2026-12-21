/** Añade lo escrito a las etiquetas, separándolo por comas y sin repetir. Conserva tildes y eñes. */
export function addTags(tags: string[], written: string): string[] {
  const added = written.split(',').map((tag) =>
    tag
      .trim()
      .toLowerCase()
      .normalize('NFC')
      .replace(/[^\p{L}\p{N}-]/gu, ''),
  );
  return [...new Set([...tags, ...added.filter(Boolean)])];
}
