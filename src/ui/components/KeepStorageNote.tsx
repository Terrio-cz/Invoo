import { useEffect, useRef, useState } from 'react';
import type { Invoice } from '../../domain/invoice';
import { isKeepDenied } from '../keepRefusal';
import { askToKeep, asksTheUser, canAskToKeep, isKept } from '../keepStorage';
import { useFocusAfterRemoval } from '../useFocusAfterRemoval';

/** Whether the browser agreed not to delete the data by itself, and the button that asks it. */
export function KeepStorageNote({ invoices }: { invoices: Invoice[] }) {
  const [kept, setKept] = useState<boolean | null>(null);
  const [denied, setDenied] = useState(false);
  const [refused, setRefused] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const newest = useRef(0);
  const note = useRef<HTMLDivElement>(null);
  // Not the live region itself, which would be read a second time.
  const onClick = useFocusAfterRemoval(() => note.current?.focus({ preventScroll: true }));

  // Read again after a change of the invoices: a restore can be the moment the browser is first asked.
  useEffect(() => {
    let current = true;
    void Promise.all([isKept(), isKeepDenied()]).then(([agreed, forGood]) => {
      if (!current) return;
      setKept(agreed);
      setDenied(forGood);
    });
    return () => {
      current = false;
    };
  }, [invoices]);

  // A press while an answer is awaited asks again: Firefox drops its question unanswered on a click elsewhere.
  async function ask() {
    const request = ++newest.current;
    setRefused(false);
    setWaiting(asksTheUser());
    const agreed = await askToKeep();
    const forGood = !agreed && (await isKeepDenied());
    if (request !== newest.current) return;
    setWaiting(false);
    setKept(agreed);
    setDenied(forGood);
    setRefused(!agreed);
  }

  if (kept === null) return null;
  return (
    <div
      ref={note}
      tabIndex={-1}
      className="vault__keep"
      onClick={(event) => {
        // The backup around it watches its buttons the same way and would take the focus to its title later.
        event.stopPropagation();
        onClick(event);
      }}
    >
      <div role="status">
        <p>
          {kept
            ? 'Prohlížeč souhlasil, že faktury nesmaže, když mu dojde místo. Zálohu si stahuj dál.'
            : 'Prohlížeč může faktury někdy sám smazat, třeba když mu dojde místo. Zálohu si pro jistotu stáhni.'}
        </p>
        {refused && !kept ? <p>Prohlížeč teď nesouhlasil. Faktury tu máš dál, nic se nezměnilo.</p> : null}
        {waiting ? <p>Prohlížeč se teď ptá. Vyber Povolit.</p> : null}
      </div>
      {!kept && !denied && invoices.length > 0 && canAskToKeep() ? (
        <>
          {asksTheUser() && !waiting ? <p>Prohlížeč se tě na to zeptá. Vyber Povolit.</p> : null}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => void ask()}>
            Požádat prohlížeč, ať faktury nechá
          </button>
        </>
      ) : null}
    </div>
  );
}
