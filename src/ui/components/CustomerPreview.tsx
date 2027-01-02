import { useEffect, useRef, type ReactNode } from 'react';
import type { CustomerColumn } from '../../domain/customerColumns';
import type { CustomerImportPlan } from '../../domain/customerImport';
import { customerKey } from '../../domain/customerKey';
import type { Party } from '../../domain/invoice';
import { columnOption } from '../customerColumnText';
import { CUSTOMERS, czechPlural, type PluralForms } from '../czechPlural';
import { ImportNote } from './ImportNote';

/** After a verb: "Přidáme 1 odběratele". */
const CUSTOMERS_ACCUSATIVE: PluralForms = ['odběratele', 'odběratele', 'odběratelů'];
const SAVED_GENITIVE: PluralForms = ['uloženého', 'uložených', 'uložených'];
const ROWS: PluralForms = ['řádek', 'řádky', 'řádků'];

/** More added customers than this are folded away. */
const SHOWN_CUSTOMERS = 5;
/** Names of companies have commas in them. */
const BETWEEN_NAMES = ' · ';

interface CustomerPreviewProps {
  /** Null until the user says which column holds the names. */
  plan: CustomerImportPlan | null;
  /** The choice of columns; right under the lead when the user was asked for it. */
  columns: ReactNode;
  asked: boolean;
  unused: readonly CustomerColumn[];
  fileName: string;
  unsureLetters: boolean;
  /** Why the last confirmation did not go through. */
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

function leadText(plan: CustomerImportPlan | null): string {
  if (plan === null) return 'Nepoznali jsme, ve kterém sloupci je název odběratele. Vyber ho.';
  if (plan.added.length > 0) return `Přidáme ${czechPlural(plan.added.length, CUSTOMERS_ACCUSATIVE)}.`;
  if (plan.allSaved) return 'Všechny odběratele ze souboru už máš.';
  return 'V souboru není žádný odběratel, kterého by šlo přidat.';
}

/** What happens to the saved customers; nothing to say when none of them is in the file. */
function savedText({ added, completed, unchanged }: CustomerImportPlan): string | null {
  if (completed.length > 0) {
    const saved = czechPlural(completed.length, SAVED_GENITIVE);
    return `U ${saved} doplníme chybějící adresu nebo DIČ. Ostatní uložené zůstanou beze změny.`;
  }
  if (added.length === 0 || unchanged === 0) return null;
  return `${czechPlural(unchanged, CUSTOMERS_ACCUSATIVE)} ze souboru už máš. Uložené údaje se nezmění.`;
}

function People({ customers }: { customers: readonly Party[] }) {
  return (
    <ul className="import-people">
      {customers.map((customer) => {
        const { name, street, city, zip, ico } = customer;
        const address = [street, [zip, city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
        const details = [address, ico && `IČO ${ico}`].filter(Boolean).join(' · ');
        return (
          <li key={customerKey(customer)}>
            <strong>{name}</strong>
            {details ? <span>{details}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** What the import would do to the customers: the result first, the rest folded away. */
function PlanDetails({ plan, unsureLetters }: { plan: CustomerImportPlan; unsureLetters: boolean }) {
  const { added, completed, skipped, warnings } = plan;
  const saved = savedText(plan);
  const rest = added.slice(SHOWN_CUSTOMERS);
  const skippedRows = skipped.reduce((sum, { names }) => sum + names.length, 0);
  return (
    <>
      {added.length > 0 ? <People customers={added.slice(0, SHOWN_CUSTOMERS)} /> : null}
      {rest.length > 0 ? (
        <details>
          <summary>Další: {czechPlural(rest.length, CUSTOMERS)}</summary>
          <People customers={rest} />
        </details>
      ) : null}
      {saved !== null ? <p>{saved}</p> : null}
      {unsureLetters && added.length + completed.length > 0 ? (
        <p>
          <strong>Zkontroluj, že ve jménech sedí háčky a čárky.</strong> Když ne, ulož tabulku v Excelu jako CSV UTF-8 a
          vyber ji znovu.
        </p>
      ) : null}
      {warnings.length > 0 ? (
        <ul className="import-notes import-notes--warning" aria-label="Na co si dát pozor">
          {warnings.map(({ text, names }) => (
            <ImportNote key={text} text={text} names={names} forms={CUSTOMERS} separator={BETWEEN_NAMES} />
          ))}
        </ul>
      ) : null}
      {skippedRows > 0 ? (
        <details open={added.length + completed.length === 0}>
          <summary>Přeskočíme {czechPlural(skippedRows, ROWS)}</summary>
          <ul className="import-notes">
            {skipped.map(({ text, names }) => (
              <li key={text}>
                <strong>{text}</strong>
                <p className="import-names">{names.join(BETWEEN_NAMES)}</p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}

/** What the import will do, before anything is stored. */
export function CustomerPreview({
  plan,
  columns,
  asked,
  unused,
  fileName,
  unsureLetters,
  error,
  onConfirm,
  onCancel,
}: CustomerPreviewProps) {
  const lead = useRef<HTMLHeadingElement>(null);
  // Also once the names have to be asked for after all: the choice has moved up here then.
  useEffect(() => lead.current?.focus({ preventScroll: true }), [asked]);
  const added = plan?.added.length ?? 0;
  const importable = added > 0 || (plan !== null && plan.completed.length > 0);

  return (
    <div className="import-preview">
      {/* Choosing a column changes the sentence while the focus stays on the choice. */}
      <div aria-live="polite">
        <h3 className="import-lead" ref={lead} tabIndex={-1}>
          {leadText(plan)}
        </h3>
      </div>
      {asked ? columns : null}
      {plan !== null ? <PlanDetails plan={plan} unsureLetters={unsureLetters} /> : null}
      {asked ? null : columns}
      <details>
        <summary>Podrobnosti</summary>
        <ul className="import-notes">
          <li>Soubor: {fileName}</li>
          {unused.length > 0 ? <li>Nepoužité sloupce: {unused.map(columnOption).join(BETWEEN_NAMES)}</li> : null}
          {(plan?.notes ?? []).map(({ text, names }) => (
            <ImportNote key={text} text={text} names={names} forms={CUSTOMERS} separator={BETWEEN_NAMES} />
          ))}
        </ul>
      </details>
      {error !== null ? (
        <p className="field__hint field__hint--error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="import-actions">
        {importable ? (
          <button type="button" className="btn btn--primary" onClick={onConfirm}>
            {added > 0 ? `Importovat ${czechPlural(added, CUSTOMERS_ACCUSATIVE)}` : 'Doplnit údaje'}
          </button>
        ) : null}
        <button type="button" className={importable ? 'btn btn--ghost' : 'btn btn--outline'} onClick={onCancel}>
          {importable || plan === null ? 'Zrušit' : 'Zavřít'}
        </button>
      </div>
    </div>
  );
}
