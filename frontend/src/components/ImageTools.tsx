import { useRef } from 'react';
import toast from 'react-hot-toast';
import { Image, Search } from 'lucide-react';
import { compressImageFromPaste } from '../utils/imageUtils';

/** Los dos modos de poner una imagen en una cara: subirla o buscarla. */
export default function ImageTools({
  side,
  onUpload,
  onSearch,
  onPicking,
  disabled,
}: {
  side: 'frente' | 'dorso';
  /** Recibe el HTML de la imagen elegida, ya comprimida. */
  onUpload: (html: string) => void;
  onSearch: () => void;
  /** La imagen elegida se está preparando: lo que se guarde ahora iría sin ella. */
  onPicking?: (picking: boolean) => void;
  disabled?: boolean;
}) {
  const file = useRef<HTMLInputElement>(null);
  const pick = async (input: HTMLInputElement) => {
    const [image] = input.files ?? [];
    if (!image) return;
    onPicking?.(true);
    try {
      onUpload(`<img src="${await compressImageFromPaste(image)}" alt="">`);
    } catch {
      toast.error('No se ha podido leer la imagen.');
    } finally {
      input.value = '';
      onPicking?.(false);
    }
  };
  return (
    <>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => void pick(e.currentTarget)}
      />
      <button
        type="button"
        className="add-card-tool"
        disabled={disabled}
        onClick={() => file.current?.click()}
        title="Subir una imagen"
        aria-label={`Subir una imagen al ${side}`}
      >
        <Image size={18} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="add-card-tool"
        disabled={disabled}
        onClick={onSearch}
        title="Buscar una imagen"
        aria-label={`Buscar una imagen para el ${side}`}
      >
        <Search size={18} aria-hidden="true" />
      </button>
    </>
  );
}
