import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useBackToClose } from '../hooks/useBackToClose';
import { moveMenuFocus } from '../utils/menuKeys';

interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  /** Lo que la abre: con sitio de sobra, las opciones salen junto a él y no desde abajo. */
  anchor?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}

/** Píxeles que hay que arrastrar la hoja para cerrarla. */
const CLOSE_DISTANCE = 80;

const BottomSheet: React.FC<BottomSheetProps> = ({ isOpen, onClose, title, anchor, children }) => {
  const [dragY, setDragY] = useState(0);
  const startY = useRef<number | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) return;
    setDragY(0);
    startY.current = null;
  }, [isOpen]);

  useBackToClose(isOpen, onClose);

  // Debajo del botón, o encima si no cabe. La posición solo la usa el estilo de escritorio.
  useLayoutEffect(() => {
    const sheet = contentRef.current;
    const box = anchor?.current?.getBoundingClientRect();
    if (!isOpen || !sheet || !box) return;
    const below = box.bottom + 6;
    const top =
      below + sheet.offsetHeight > innerHeight - 8 ? box.top - 6 - sheet.offsetHeight : below;
    sheet.style.setProperty('--menu-top', `${Math.max(8, top)}px`);
    sheet.style.setProperty(
      '--menu-right',
      `${document.documentElement.clientWidth - box.right}px`,
    );
  }, [isOpen, anchor]);

  if (!isOpen) return null;

  // Arrastrar hacia abajo cierra la hoja, pero solo si el gesto empieza con ella arriba del todo: si
  // no, volver al principio de una hoja larga la cerraría.
  const handleTouchStart = (e: React.TouchEvent) => {
    const atTop = (contentRef.current?.scrollTop ?? 0) <= 0;
    startY.current = e.touches.length === 1 && atTop ? e.touches[0].clientY : null;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startY.current === null) return;
    if (e.touches.length > 1 || (contentRef.current?.scrollTop ?? 0) > 0) {
      cancelDrag();
      return;
    }
    setDragY(Math.max(0, e.touches[0].clientY - startY.current));
  };

  const cancelDrag = () => {
    startY.current = null;
    setDragY(0);
  };

  const handleTouchEnd = () => {
    const close = startY.current !== null && dragY > CLOSE_DISTANCE;
    cancelDrag();
    if (close) onClose();
  };

  const items = () => [
    ...(contentRef.current?.querySelectorAll<HTMLElement>('.bottom-sheet-item:not(:disabled)') ??
      []),
  ];

  return (
    <Dialog.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay asChild>
          <div
            className={`bottom-sheet-overlay${anchor ? ' is-anchored' : ''}`}
            role="presentation"
            onClick={(e) => e.stopPropagation()}
            style={{ opacity: dragY > 0 ? Math.max(0, 1 - dragY / 300) : 1 }}
          >
            <Dialog.Content
              asChild
              aria-describedby={undefined}
              onKeyDown={(e) => moveMenuFocus(e, items())}
              onOpenAutoFocus={(event) => {
                previousFocus.current =
                  document.activeElement instanceof HTMLElement ? document.activeElement : null;
                // La primera opción y no la × de cerrar, que es lo que enfocaría Radix.
                const [first] = items();
                if (!first) return;
                event.preventDefault();
                first.focus();
              }}
              onCloseAutoFocus={(event) => {
                if (previousFocus.current?.isConnected) {
                  event.preventDefault();
                  previousFocus.current.focus();
                }
              }}
            >
              <div
                ref={contentRef}
                className="bottom-sheet-content"
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onTouchCancel={cancelDrag}
                style={{
                  transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
                  transition: dragY > 0 ? 'none' : 'transform 0.3s cubic-bezier(0.32, 0.72, 0, 1)',
                }}
              >
                <div className="bottom-sheet-drag-handle" />
                <Dialog.Title asChild>
                  <h3 className="bottom-sheet-title">{title}</h3>
                </Dialog.Title>
                <Dialog.Close className="icon-btn sheet-close" aria-label="Cerrar menú">
                  ×
                </Dialog.Close>
                {children}
              </div>
            </Dialog.Content>
          </div>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

export default BottomSheet;
