import { useEffect, useRef } from 'react';
import { formatCzechDate } from '../../domain/dates';
import { SKIP_IN_FILE, STORED_LEFT_OUT, type FakturoidImportPlan } from '../../domain/fakturoidImport';
import { formatCzk } from '../../domain/money';
import { CUSTOMERS, czechPlural, INVOICES, type PluralForms } from '../czechPlural';
import { ImportNote } from './ImportNote';

/** After a verb: "Přidáme 1 fakturu". */
const INVOICES_ACCUSATIVE: PluralForms = ['fakturu', 'faktury', 'faktur'];

interface FakturoidPreviewProps {
  plan: FakturoidImportPlan;
  fileName: string;
  /** Why the last confirmation did not go through. */
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/** A date that never splits at the end of a line. */
const unbrokenDate = (isoDate: string) => formatCzechDate(isoDate).replaceAll(' ', '\u00a0');

function leadText({ invoices, firstDate, lastDate, totalCents, skipped, problem }: FakturoidImportPlan): string {
  if (problem !== null) return 'Faktury z tohoto souboru teď přidat nejde.';
  const what = `Přidáme ${czechPlural(invoices.length, INVOICES_ACCUSATIVE)}`;
  if (invoices.length === 1) return `${what} z ${unbrokenDate(firstDate)} za ${formatCzk(totalCents)}.`;
  if (invoices.length > 1) {
    const sameDay = firstDate === lastDate;
    const period = sameDay
      ? `z ${unbrokenDate(firstDate)}`
      : `od ${unbrokenDate(firstDate)} do ${unbrokenDate(lastDate)}`;
    return `${what} ${period}, dohromady za ${formatCzk(totalCents)}.`;
  }
  return skipped.every(({ text }) => text === SKIP_IN_FILE.stored)
    ? 'Všechny faktury z tohoto souboru už v Invoo máš.'
    : 'V souboru není žádná nová faktura, kterou by Invoo umělo přidat.';
}

/**
 * Nothing changes for an invoice saved earlier, whether the overviews count it or not, unless a warning says the saved
 * ones will stop counting; one whose number another invoice holds is missing like the rest.
 */
function skippedFootnote({ skipped, warnings }: FakturoidImportPlan): string | null {
  const inInvoo = skipped.filter(({ text }) => text === SKIP_IN_FILE.stored);
  if (inInvoo.length === skipped.length) return null;
  const missing = 'Přeskočené faktury se nepočítají do přehledu ani do obratu.';
  const unchanged = inInvoo.length > 0 && !warnings.some(({ text }) => text === STORED_LEFT_OUT);
  return unchanged ? `${missing} U těch, které už v Invoo máš, se nic nemění.` : missing;
}

/** What the import will do, before anything is stored: the result first, the rest folded away. */
export function FakturoidPreview({ plan, fileName, error, onConfirm, onCancel }: FakturoidPreviewProps) {
  const lead = useRef<HTMLHeadingElement>(null);
  useEffect(() => lead.current?.focus({ preventScroll: true }), []);
  const { invoices, skipped, skippedCount, warnings, notes, supplier, newCustomers, problem } = plan;
  const importable = invoices.length > 0 && problem === null;
  const footnote = skippedFootnote(plan);

  return (
    <div className="import-preview">
      <h3 className="import-lead" ref={lead} tabIndex={-1}>
        {leadText(plan)}
      </h3>
      {importable ? (
        <p className="field__hint">
          Každá bude mít jen jeden řádek s celkovou částkou, jednotlivé položky v souboru nejsou. Původní faktury si
          proto nech.
        </p>
      ) : null}
      {warnings.length > 0 && problem === null ? (
        <ul className="import-notes import-notes--warning" aria-label="Na co si dát pozor">
          {warnings.map((note) => (
            <ImportNote key={note.text} text={note.text} names={note.numbers} forms={INVOICES} separator=", " />
          ))}
        </ul>
      ) : null}
      {skippedCount > 0 && problem === null ? (
        <details open={invoices.length === 0}>
          <summary>Přeskočíme {czechPlural(skippedCount, INVOICES_ACCUSATIVE)}</summary>
          <ul className="import-notes">
            {skipped.map(({ text, numbers }) => (
              <li key={text}>
                <strong>{text}</strong>
                <p className="import-names">{numbers.join(', ')}</p>
              </li>
            ))}
          </ul>
          {footnote !== null ? <p className="field__hint">{footnote}</p> : null}
        </details>
      ) : null}
      {supplier && problem === null ? (
        <details>
          <summary>Podrobnosti</summary>
          <ul className="import-notes">
            <li>Soubor: {fileName}</li>
            <li>
              Dodavatel: {supplier.party.name}, IČO {supplier.party.ico}, {supplier.vatPayer ? 'plátce' : 'neplátce'}{' '}
              DPH
            </li>
            <li>Do seznamu přibude: {czechPlural(newCustomers, CUSTOMERS)}</li>
            {notes.map((note) => (
              <ImportNote key={note.text} text={note.text} names={note.numbers} forms={INVOICES} separator=", " />
            ))}
          </ul>
        </details>
      ) : null}
      {(error ?? problem) ? (
        <p className="field__hint field__hint--error" role="alert">
          {error ?? problem}
        </p>
      ) : null}
      <div className="import-actions">
        {importable ? (
          <button type="button" className="btn btn--primary" onClick={onConfirm}>
            Importovat {czechPlural(invoices.length, INVOICES_ACCUSATIVE)}
          </button>
        ) : null}
        <button type="button" className={importable ? 'btn btn--ghost' : 'btn btn--outline'} onClick={onCancel}>
          {importable ? 'Zrušit' : 'Zavřít'}
        </button>
      </div>
    </div>
  );
}
