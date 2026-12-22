import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

let openModalCount = 0;
let previousBodyOverflow = '';

interface ModalPortalProps {
  children: ReactNode;
}

/**
 * Renders modals and bottom sheets directly into document.body so no ancestor
 * transform, filter, backdrop-filter, or overflow rule can misplace fixed overlays.
 * Also locks background page scrolling while one or more modals are open.
 */
export function ModalPortal({ children }: ModalPortalProps) {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (openModalCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openModalCount += 1;
    return () => {
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
      }
    };
  }, []);

  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}
