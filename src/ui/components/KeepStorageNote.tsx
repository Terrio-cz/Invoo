import { useEffect, useRef, useState } from 'react';
import type { Invoice } from '../../domain/invoice';
import { askToKeep, asksTheUser, canAskToKeep, isKept } from '../keepStorage';
import { useFocusAfterRemoval } from '../useFocusAfterRemoval';

/** Whether the browser agreed not to delete the data by itself, and the button that asks it. */
export function KeepStorageNote({ invoices }: { invoices: Invoice[] }) {
  const [kept, setKept] = useState<boolean | null>(null);
  const [refused, setRefused] = useState(false);
  const asking = useRef(false);
  const answer = useRef<HTMLDivElement>(null);
  const onClick = useFocusAfterRemoval(() => answer.current?.focus({ preventScroll: true }));

  // Read again after a change of the invoices: a restore can be the moment the browser is first asked.
  useEffect(() => {
    let current = true;
    void isKept().then((agreed) => {
      if (current) setKept(agreed);
    });
    return () => {
      current = false;
    };
  }, [invoices]);

  async function ask() {
    if (asking.current) return;
    asking.current = true;
    setRefused(false);
    const agreed = await askToKeep();
    asking.current = false;
    setKept(agreed);
    setRefused(!agreed);
  }

  if (kept === null) return null;
  return (
    <div
      className="vault__keep"
      onClick={(event) => {
        // The backup around it watches its buttons the same way and would take the focus to its title later.
        event.stopPropagation();
        onClick(event);
      }}
    >
      <div ref={answer} role="status" tabIndex={-1}>
        <p>
          {kept
            ? 'Prohlížeč souhlasil, že faktury sám nesmaže, ani když mu dojde místo. Zálohu si stahuj dál.'
            : 'Když prohlížeči dojde místo, může faktury smazat. Stává se to málokdy, ale zálohu si pro jistotu stáhni.'}
        </p>
        {refused && !kept ? <p>Prohlížeč teď nesouhlasil. Faktury tu máš dál, nic se nezměnilo.</p> : null}
      </div>
      {!kept && invoices.length > 0 && canAskToKeep() ? (
        <>
          {asksTheUser() ? <p>Prohlížeč se tě na to zeptá. Vyber Povolit.</p> : null}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => void ask()}>
            Požádat prohlížeč, ať faktury nechá
          </button>
        </>
      ) : null}
    </div>
  );
}
