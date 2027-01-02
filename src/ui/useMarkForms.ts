import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Invoice } from '../domain/invoice';
import type { InvoiceMark } from '../domain/invoiceMark';
import { MARK_GONE } from '../domain/records';
import { useToast } from './components/Toast';
import { useLoadHold } from './linkedFileContext';

/** The date forms of a document page and where the focus goes when a change takes a control away. */
export function useMarkForms(doc: Invoice | undefined) {
  const toast = useToast();
  const [editing, setEditing] = useState<InvoiceMark | null>(null);
  // The open date form was filled from the current data, so newer data from the linked file waits for it. A form
  // whose document is gone is not shown any more, and must not keep the data waiting.
  useLoadHold(doc !== undefined && editing !== null);
  const [lostForms, setLostForms] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  // Another tab removed the mark under the open form (the own toggles close it first). Adjusted while rendering, so
  // the form cannot come back when the mark is set again.
  const marked = {
    sent: doc?.sentAt !== null,
    reminded: doc?.remindedAt !== null,
    paid: doc?.paid,
  };
  if (doc && editing !== null && !marked[editing]) {
    setEditing(null);
    setLostForms(lostForms + 1);
  }
  useEffect(() => {
    if (lostForms === 0) return;
    toast(MARK_GONE);
    // Only when the focus fell with the form, not from wherever else the user has it.
    if (document.activeElement === document.body) heading.current?.focus();
  }, [lostForms, toast]);

  /** The change is made at once; if the pressed button left with it, the sentence that says the new state has focus. */
  function afterChange<T>(change: () => T): T {
    const done: { value?: T } = {};
    flushSync(() => {
      done.value = change();
    });
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
    return done.value as T;
  }

  const formState = (mark: InvoiceMark) => ({
    mark,
    open: editing === mark,
    onOpen: () => setEditing(mark),
    onClose: () => setEditing(null),
  });

  /** A mark about to be removed takes its open form with it. */
  const closeForm = (mark: InvoiceMark) => setEditing((open) => (open === mark ? null : open));

  return { heading, afterChange, formState, closeForm };
}
