import { useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { Loader2, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { editableHtml } from '../lib/cardHtml';
import { errorMessage } from '../lib/errorMessage';
import { isGone } from '../lib/goneNote';
import { forgetNoteDraft, useNoteDraft } from '../lib/noteDraft';
import { parseNoteFields } from '../lib/noteFields';
import { useUnsavedWork } from '../lib/reloadGuard';
import { createRequestKey } from '../lib/requestKey';
import { editedTags, tagList } from '../lib/tags';
import { hasCardContent } from '../lib/utils';
import { notesApi } from '../services/api';
import type { Note } from '../types';
import { imageQuery, searchedImage } from '../utils/imageSearch';
import { handleCardPaste } from '../utils/imageUtils';
import { insertAtCursor } from '../utils/insertAtCursor';
import { readableText } from '../utils/quizOptions';
import ImageSearchModal from './ImageSearchModal';
import ImageTools from './ImageTools';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';

const readableTags = (tags?: string) => tagList(tags).join(', ');

/** Lo que tenía la nota al abrirla; la de huecos solo tiene un texto, que hace de frente. */
function originalOf(note: Note | null) {
  const fields = parseNoteFields(note?.fieldsJson ?? '{}');
  return {
    fields,
    front: fields[note?.noteType === 'cloze' ? 'text' : 'front'] || '',
    back: fields.back || '',
    tags: readableTags(note?.tags),
  };
}

/** Editar una tarjeta en un diálogo: en la lista de tarjetas, en mitad de un repaso o al crearla desde el tutor. */
export default function NoteEditor({
  note,
  onClose,
  onSaved,
  onOutdated,
  onGone,
  onDelete,
}: {
  /** La nota que se edita, o una nueva si no tiene `id`; sin ella, cerrado. */
  note: Note | null;
  onClose: () => void;
  onSaved: (note: Note) => void;
  /** Se cambió en otro sitio y no se ha guardado: lo que hay en pantalla está anticuado. */
  onOutdated?: () => void;
  /** Se borró en otro sitio. */
  onGone?: () => void;
  onDelete?: (note: Note) => void;
}) {
  // Al cerrar se sigue enseñando la última mientras desaparece el diálogo.
  const [shown, setShown] = useState(note);
  const original = originalOf(shown);
  const cloze = shown?.noteType === 'cloze';
  const [editFront, setEditFront] = useState(original.front);
  const [editBack, setEditBack] = useState(original.back);
  const [editTags, setEditTags] = useState(original.tags);
  /** Cara que falta por escribir al intentar guardar. */
  const [missing, setMissing] = useState<'front' | 'back' | null>(null);
  const [opened, setOpened] = useState(!!note);
  if (!!note !== opened) setOpened(!!note);
  if (note && (note !== shown || !opened)) {
    const next = originalOf(note);
    setShown(note);
    setEditFront(next.front);
    setEditBack(next.back);
    setEditTags(next.tags);
    setMissing(null);
  }

  const editFrontRef = useRef<HTMLDivElement>(null);
  const editBackRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);
  const requestKey = useRef(createRequestKey());
  const [discarding, setDiscarding] = useState(false);
  const editChanged =
    !!note &&
    (editFront !== original.front || editBack !== original.back || editTags !== original.tags);
  useUnsavedWork(editChanged);
  const { draft, adopt, dismiss } = useNoteDraft(
    note,
    original,
    { front: editFront, back: editBack, tags: editTags },
    editChanged,
  );
  const recover = () => {
    if (!draft) return;
    if (editFrontRef.current) editFrontRef.current.innerHTML = editableHtml(draft.front);
    if (editBackRef.current) editBackRef.current.innerHTML = editableHtml(draft.back);
    setEditFront(draft.front);
    setEditBack(draft.back);
    setEditTags(draft.tags);
    adopt();
    editFrontRef.current?.focus();
  };
  /** Cierra la edición; si hay cambios, antes pregunta (tocar fuera o «atrás» es fácil sin querer). */
  const closeEdit = () => {
    if (saving) return;
    if (editChanged) setDiscarding(true);
    else onClose();
  };

  const [searchingImage, setSearchingImage] = useState<'front' | 'back' | null>(null);
  const insertImage = (side: 'front' | 'back', html: string) => {
    const editor = (side === 'front' ? editFrontRef : editBackRef).current;
    insertAtCursor(editor, html);
    if (!editor) return;
    (side === 'front' ? setEditFront : setEditBack)(editor.innerHTML);
    if (missing === side) setMissing(null);
  };
  const sideHeading = (side: 'front' | 'back', name: string) => (
    <div className="note-edit-heading">
      <span className="form-label text-sm">{name}</span>
      <ImageTools
        side={side === 'front' ? 'frente' : 'dorso'}
        onUpload={(html) => insertImage(side, html)}
        onSearch={() => setSearchingImage(side)}
        onPicking={setPicking}
        disabled={saving}
      />
    </div>
  );

  const save = async () => {
    if (!note || saving || picking) return;
    const empty = !hasCardContent(editFront)
      ? 'front'
      : !cloze && !hasCardContent(editBack)
        ? 'back'
        : null;
    setMissing(empty);
    if (empty) return (empty === 'front' ? editFrontRef : editBackRef).current?.focus();
    setSaving(true);
    try {
      const changes = {
        fieldsJson: JSON.stringify({
          ...original.fields,
          ...(cloze ? { text: editFront } : { front: editFront, back: editBack }),
        }),
        tags: editedTags(note.tags, editTags),
      };
      let saved: Note;
      if (note.id) saved = await notesApi.update(note.id, { ...changes, version: note.version });
      else {
        const { deckId, noteType } = note;
        const created = { deckId, noteType, ...changes };
        saved = await notesApi.create(created, requestKey.current.for(JSON.stringify(created)));
        requestKey.current.done();
      }
      forgetNoteDraft(note);
      onSaved({ ...note, ...changes, ...saved });
      onClose();
      toast.success(note.id ? 'Tarjeta guardada' : 'Tarjeta añadida');
    } catch (error) {
      if (note.id && isGone(error)) {
        forgetNoteDraft(note);
        return onGone?.();
      }
      requestKey.current.failed(error);
      if (isAxiosError(error) && error.response?.status === 409) onOutdated?.();
      toast.error(errorMessage(error, 'No se ha podido guardar la tarjeta.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog open={!!note} onOpenChange={(open) => !open && closeEdit()}>
        <DialogContent
          className="max-w-[500px]"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const editor = editFrontRef.current;
            if (!editor) return;
            // Se sigue por el final del texto.
            editor.focus();
            const cursor = window.getSelection();
            cursor?.selectAllChildren(editor);
            cursor?.collapseToEnd();
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || saving) return;
            event.preventDefault();
            void save();
          }}
        >
          <DialogHeader>
            <DialogTitle>{shown?.id ? 'Editar tarjeta' : 'Nueva tarjeta'}</DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="note-draft" role="status">
              <p>
                {draft.version === note?.version
                  ? 'Tienes cambios sin guardar de la última vez.'
                  : 'Tienes cambios sin guardar, pero la tarjeta se ha cambiado después.'}
              </p>
              <Button size="sm" onClick={recover}>
                Recuperar
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (note) forgetNoteDraft(note);
                  dismiss();
                  editFrontRef.current?.focus();
                }}
              >
                Descartar
              </Button>
            </div>
          )}
          <div className="flex flex-col gap-4 my-4">
            <div>
              {sideHeading('front', cloze ? 'Texto con huecos' : 'Frente')}
              <div
                ref={editFrontRef}
                className={`form-input min-h-[80px] p-3${missing === 'front' ? ' is-missing' : ''}`}
                contentEditable={!saving}
                role="textbox"
                aria-multiline="true"
                aria-label="Frente de la tarjeta"
                aria-invalid={missing === 'front'}
                aria-describedby={missing === 'front' ? 'edit-front-missing' : undefined}
                tabIndex={0}
                dangerouslySetInnerHTML={{
                  __html: editableHtml(original.front),
                }}
                onPaste={(e) => void handleCardPaste(e, undefined, setPicking)}
                onInput={(e) => {
                  setEditFront(e.currentTarget.innerHTML);
                  if (missing === 'front') setMissing(null);
                }}
              />
              {missing === 'front' && (
                <p className="field-missing" id="edit-front-missing" role="alert">
                  {cloze ? 'Escribe el texto' : 'Escribe el frente'}
                </p>
              )}
            </div>
            {!cloze && (
              <div>
                {sideHeading('back', 'Dorso')}
                <div
                  ref={editBackRef}
                  className={`form-input min-h-[80px] p-3${missing === 'back' ? ' is-missing' : ''}`}
                  contentEditable={!saving}
                  role="textbox"
                  aria-multiline="true"
                  aria-label="Dorso de la tarjeta"
                  aria-invalid={missing === 'back'}
                  aria-describedby={missing === 'back' ? 'edit-back-missing' : undefined}
                  tabIndex={0}
                  dangerouslySetInnerHTML={{
                    __html: editableHtml(original.back),
                  }}
                  onPaste={(e) => void handleCardPaste(e, undefined, setPicking)}
                  onInput={(e) => {
                    setEditBack(e.currentTarget.innerHTML);
                    if (missing === 'back') setMissing(null);
                  }}
                />
                {missing === 'back' && (
                  <p className="field-missing" id="edit-back-missing" role="alert">
                    Escribe el dorso
                  </p>
                )}
              </div>
            )}
            <div>
              <label htmlFor="edit-tags" className="form-label mb-1 block text-sm">
                Etiquetas
              </label>
              <input
                id="edit-tags"
                className="form-input w-full"
                autoComplete="off"
                placeholder="Separadas por comas"
                readOnly={saving}
                value={editTags}
                onChange={(e) => setEditTags(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter className="note-edit-actions gap-3">
            {onDelete && (
              <Button
                variant="ghost"
                className="note-delete"
                disabled={saving}
                onClick={() => note && onDelete(note)}
              >
                <Trash2 aria-hidden="true" /> Eliminar
              </Button>
            )}
            {/* Sin `disabled`: se perdería el foco y las teclas llegarían a la pantalla de detrás. */}
            <Button
              className="flex-1"
              onClick={save}
              aria-disabled={saving || picking}
              aria-label={saving ? 'Guardando' : undefined}
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Guardar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {searchingImage && (
        <ImageSearchModal
          isOpen
          initialQuery={imageQuery(
            ...(searchingImage === 'front' ? [editFront, editBack] : [editBack, editFront]).map(
              readableText,
            ),
          )}
          onSelect={(image) => {
            setSearchingImage(null);
            insertImage(searchingImage, searchedImage(image));
          }}
          onClose={() => setSearchingImage(null)}
        />
      )}

      <Dialog open={discarding} onOpenChange={setDiscarding}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Descartar los cambios?</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm my-2">No se han guardado.</p>
          <DialogFooter className="mt-4 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setDiscarding(false)}>
              Seguir editando
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              onClick={() => {
                setDiscarding(false);
                if (note) forgetNoteDraft(note);
                onClose();
              }}
            >
              Descartar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
