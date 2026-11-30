import { useEffect } from 'react';
import { travarRolagem } from '@/components/ui/travarRolagem';

export function useModalBehavior(isOpen: boolean, onClose: () => void) {
  useEffect(() => {
    if (!isOpen) return;

    const liberarRolagem = travarRolagem();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      liberarRolagem();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);
}
