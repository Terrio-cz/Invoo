import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { isValidDic } from '../../czech/dic';
import { isValidIco } from '../../czech/ico';
import type { Invoice, Party } from '../../domain/invoice';
import { LIMITS } from '../../domain/limits';
import { nameKey } from '../../domain/nameKey';
import { hasDetails, isSavedAs, leftBehind } from '../../domain/savedCustomer';
import type { AresLookupState } from '../aresLookup';
import { onEnter } from '../onEnter';
import { AresLookup } from './AresLookup';
import { Field } from './Field';
import { IconPlus } from './Icons';

const FIRST_PICKS = 5;
const initials = (name: string) =>
  name
    .split(/[\s,.]+/)
    .filter((word) => /^\p{L}/u.test(word))
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');

interface CustomerTrayProps {
  customer: Party;
  customers: Party[];
  invoices: readonly Invoice[];
  ares: AresLookupState;
  dicRequired: boolean;
  dicError: string | null;
  /** The fields are needed whatever is picked: a refused save points into them. */
  openFields: boolean;
  onChange: (changes: Partial<Party>) => void;
  onPick: (customer: Party) => void;
  onNew: () => void;
  onClearDetails: () => void;
  onLookUp: () => void;
}

/** Who the invoice is for: people already invoiced are one click away, somebody new needs only the IČO. */
export function CustomerTray(props: CustomerTrayProps) {
  const {
    customer,
    customers,
    invoices,
    ares,
    dicRequired,
    dicError,
    openFields,
    onChange,
    onPick,
    onNew,
    onClearDetails,
    onLookUp,
  } = props;
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const recent = useMemo(() => {
    const last = new Map<string, string>();
    for (const invoice of invoices) {
      const key = nameKey(invoice.customer.name);
      if (invoice.issueDate > (last.get(key) ?? '')) last.set(key, invoice.issueDate);
    }
    return [...customers].sort((a, b) =>
      (last.get(nameKey(b.name)) ?? '').localeCompare(last.get(nameKey(a.name)) ?? ''),
    );
  }, [customers, invoices]);

  const typed = nameKey(customer.name);
  const chosen = customers.find((saved) => isSavedAs(customer, saved));
  const stale = leftBehind(customer, customers);
  const matching = typed && !chosen ? recent.filter((saved) => nameKey(saved.name).includes(typed)) : recent;
  const picks = all ? matching : matching.slice(0, FIRST_PICKS);
  // Fields a refused save asked for stay open: the first keystroke clears the problem.
  if (openFields && !editing) setEditing(true);
  // Fields that no button of the tray can close.
  const held = openFields || customers.length === 0 || stale !== null || (typed !== '' && !matching.length);
  const fields = editing || held;

  /** Each of these buttons leaves the page with the list it changes, so the focus is moved on by hand. */
  const showAll = () => {
    flushSync(() => setAll(true));
    box.current?.querySelectorAll<HTMLElement>('.pick')[FIRST_PICKS]?.focus();
  };
  const edit = () => {
    flushSync(() => setEditing(true));
    document.getElementById('c-ico')?.focus();
  };
  const backToPicks = () => {
    flushSync(() => setEditing(false));
    box.current?.querySelector<HTMLElement>('.pick')?.focus();
  };

  return (
    <div className="tray__body" ref={box}>
      <h2>Komu fakturuješ?</h2>
      {fields ? null : (
        <div className="picks" role="group" aria-label="Komu fakturuješ znovu">
          {picks.map((saved) => (
            <button
              key={`${saved.ico}-${saved.name}`}
              type="button"
              className="pick"
              aria-pressed={saved === chosen}
              onClick={() => onPick(saved)}
            >
              <span className="pick__face" aria-hidden="true">
                {initials(saved.name)}
              </span>
              <span className="pick__text">
                <strong>{saved.name}</strong>
                <span>{saved.city}</span>
              </span>
            </button>
          ))}
          <button
            type="button"
            className="pick pick--new"
            onClick={() => {
              setEditing(true);
              onNew();
            }}
          >
            <span className="pick__face" aria-hidden="true">
              <IconPlus size={20} />
            </span>
            <span className="pick__text">
              <strong>Někdo nový</strong>
              <span>stačí IČO</span>
            </span>
          </button>
        </div>
      )}
      {!fields && matching.length > picks.length ? (
        <button type="button" className="btn btn--ghost" onClick={showAll}>
          Ukázat všechny ({matching.length})
        </button>
      ) : null}
      {!fields && (chosen || hasDetails(customer)) ? (
        <button type="button" className="btn btn--ghost" onClick={edit}>
          Upravit adresu a údaje
        </button>
      ) : null}
      {stale ? (
        <p className="tray__left">
          <span>Adresa a IČO zůstaly od {stale.name.replace(/\.$/, '')}.</span>
          <button type="button" className="btn btn--light btn--sm" onClick={onClearDetails}>
            Vymazat je
          </button>
        </p>
      ) : null}
      {/* What is being typed into does not close under the hands, whatever it comes to match. */}
      {fields ? (
        <div className="grid-2" onFocus={() => setEditing(true)}>
          <Field
            label="IČO"
            htmlFor="c-ico"
            hint={
              customer.ico && !isValidIco(customer.ico)
                ? 'Tohle IČO nesedí, zkontroluj číslice. U zahraniční firmy to nevadí.'
                : 'Když ho nemáš, nech prázdné.'
            }
          >
            <input
              id="c-ico"
              className="input"
              inputMode="numeric"
              autoComplete="off"
              maxLength={LIMITS.text}
              value={customer.ico}
              onChange={(event) => onChange({ ico: event.target.value })}
              onKeyDown={(event) => onEnter(event, onLookUp)}
            />
          </Field>
          <AresLookup id="c-ares" state={ares} onStart={onLookUp} />
          <Field label="Ulice a číslo" htmlFor="c-street" className="span-2">
            <input
              id="c-street"
              className="input"
              maxLength={LIMITS.text}
              value={customer.street}
              onChange={(event) => onChange({ street: event.target.value })}
            />
          </Field>
          <Field label="PSČ" htmlFor="c-zip">
            <input
              id="c-zip"
              className="input"
              inputMode="numeric"
              maxLength={LIMITS.text}
              value={customer.zip}
              onChange={(event) => onChange({ zip: event.target.value })}
            />
          </Field>
          <Field label="Město" htmlFor="c-city">
            <input
              id="c-city"
              className="input"
              maxLength={LIMITS.text}
              value={customer.city}
              onChange={(event) => onChange({ city: event.target.value })}
            />
          </Field>
          <Field
            label={dicRequired ? 'DIČ' : 'DIČ (nepovinné)'}
            htmlFor="c-dic"
            error={dicError}
            hint={customer.dic && !isValidDic(customer.dic) ? 'České DIČ má tvar CZ a 8 až 10 číslic.' : undefined}
          >
            <input
              id="c-dic"
              className="input"
              maxLength={LIMITS.text}
              value={customer.dic}
              onChange={(event) => onChange({ dic: event.target.value })}
            />
          </Field>
        </div>
      ) : null}
      {fields && !held ? (
        <button type="button" className="btn btn--ghost tray__back" onClick={backToPicks}>
          Vybrat někoho známého
        </button>
      ) : null}
    </div>
  );
}
