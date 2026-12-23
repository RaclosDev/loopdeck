/** Una foto que no llega (sin conexión, o retirada de su web) deja un texto en su sitio, no una tarjeta en blanco. */
export function nameMissingPhotos(doc: Document = document): void {
  // `error` no burbujea: se escucha en la captura. Los editores quedan fuera, que guardarían el texto.
  doc.addEventListener(
    'error',
    ({ target }) => {
      if (
        target instanceof HTMLImageElement &&
        target.closest('.flashcard-text, .flashcard-content, .note-content')
      )
        target.alt ||= 'Foto no disponible';
    },
    true,
  );
}
