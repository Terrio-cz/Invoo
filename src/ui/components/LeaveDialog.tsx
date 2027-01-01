import { useLayoutEffect, useRef } from 'react';
import { useLoadHold } from '../linkedFileContext';

interface LeaveDialogProps {
  /** The question: what would be lost. */
  title: string;
  saveLabel: string;
  onSave: () => void;
  onDiscard: () => void;
  onStay: () => void;
}

/** The question before a page with unsaved changes is left. Closing it gives the focus back to where it was. */
export function LeaveDialog({ title, saveLabel, onSave, onDiscard, onStay }: LeaveDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  // The page must not open anew for Google, nor take newer data, while it waits for the answer.
  useLoadHold(true);
  useLayoutEffect(() => {
    const box = dialog.current;
    box?.showModal();
    return () => box?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="leave"
      aria-labelledby="leave-title"
      onCancel={(event) => {
        event.preventDefault();
        onStay();
      }}
    >
      <h2 id="leave-title">{title}</h2>
      <button type="button" className="btn btn--primary" onClick={onSave}>
        {saveLabel}
      </button>
      <button type="button" className="btn btn--outline" onClick={onDiscard}>
        Zahodit změny
      </button>
      <button type="button" className="btn btn--ghost" onClick={onStay}>
        Zpátky k úpravám
      </button>
    </dialog>
  );
}
