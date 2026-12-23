/** Lo que admite el servidor (DeckDocumentService). */
const MAX_BYTES = 15 * 1024 * 1024;
/** El índice de un .docx, que es un zip, va al final: 22 bytes y un comentario de hasta 64 KB. */
const INDEX_BYTES = 22 + 65_535;

const startsAt = (bytes: Uint8Array, at: number, mark: number[]) =>
  mark.every((byte, i) => bytes[at + i] === byte);

/** Por qué no sirve el archivo, antes de gastar datos en subirlo; `null` si parece un Word entero. */
export async function wordFileProblem(file: File): Promise<string | null> {
  if (file.size > MAX_BYTES) return 'El archivo es demasiado grande: como máximo 15 MB.';
  const damaged = 'El archivo está dañado o no es de Word. Prueba a guardarlo otra vez como .docx.';
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (!startsAt(head, 0, [0x50, 0x4b, 0x03, 0x04])) return damaged;
  const tail = new Uint8Array(await file.slice(-INDEX_BYTES).arrayBuffer());
  for (let at = tail.length - 22; at >= 0; at--)
    if (startsAt(tail, at, [0x50, 0x4b, 0x05, 0x06])) {
      const end = new DataView(tail.buffer, at);
      const [size, start] = [end.getUint32(12, true), end.getUint32(16, true)];
      const names = new TextDecoder('latin1').decode(
        await file.slice(start, start + size).arrayBuffer(),
      );
      return /word\/document\d*\.xml/.test(names) ? null : damaged;
    }
  return damaged;
}
