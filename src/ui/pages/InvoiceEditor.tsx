import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isValidDic } from '../../czech/dic';
import { isValidIco } from '../../czech/ico';
import { addDays, diffDays, formatCzechDate } from '../../domain/dates';
import type { Discount } from '../../domain/discount';
import { defaultAppearance } from '../../domain/invoiceAppearance';
import { VAT_TREATMENTS, type CatalogItem, type Invoice, type InvoiceItem, type Party } from '../../domain/invoice';
import { uniqueInvoiceId, variableSymbolFor } from '../../domain/invoiceNumber';
import { invoiceTotals, itemTotalCents } from '../../domain/invoiceTotals';
import {
  findInvoiceProblem,
  invoiceDiscountProblem,
  isCompleteSupplier,
  itemDiscountProblem,
  type InvoiceProblem,
} from '../../domain/invoiceValidation';
import { parseItemPrice, parseItemQuantity } from '../../domain/itemInput';
import { LIMITS } from '../../domain/limits';
import { logoUrl } from '../../domain/logos';
import { asksToCheckZero, isUncheckedZero, withCheckedRows } from '../../domain/migratedRow';
import { centsToInput, formatCzk, formatQuantity } from '../../domain/money';
import { adoptSupplier, createBlankInvoice, newItem, refreshDraft } from '../../domain/newInvoice';
import { asksAboutSavedZero, byDescription, byName, saveProblem, zeroRateOrigin } from '../../domain/records';
import { completeSupplierSnapshot, savedProfile, snapshotOf } from '../../domain/supplierProfile';
import {
  defaultVatRate,
  parseVatTreatment,
  raisesFilledRate,
  usesReverseCharge,
  vatLabel,
} from '../../domain/vatTreatment';
import { newRowId, todayIso } from '../clock';
import { afterPress } from '../afterPress';
import { AdSlot } from '../components/AdSlot';
import { AresLookup } from '../components/AresLookup';
import { DecimalInput } from '../components/DecimalInput';
import { DiscountInput } from '../components/DiscountInput';
import { Eyes } from '../components/Eyes';
import { Field } from '../components/Field';
import { IconDownload, IconPlus, IconTrash } from '../components/Icons';
import { InvoicePaper } from '../components/InvoicePaper';
import { NotFound } from '../components/NotFound';
import { TemplatePicker } from '../components/TemplatePicker';
import { useToast } from '../components/Toast';
import { Toggle } from '../components/Toggle';
import { onEnter } from '../onEnter';
import { printInvoice } from '../printInvoice';
import { copyKey, NEW_INVOICE_DRAFT, raisedInvoices } from '../raisedInvoices';
import { navigate, toHash } from '../router';
import { useStore } from '../StoreProvider';
import { notStored } from '../texts';
import { useAresLookup } from '../useAresLookup';
import { useDocumentTitle } from '../useDocumentTitle';

const TERMS = [7, 14, 30];
const CATALOG_LIST = 'catalog-items';
const PAYER_DISCOUNT_HINT = 'Sleva v Kč je bez DPH.';
const REVERSE_CHARGE_HINT =
  'Přenesená daňová povinnost (PDP): fakturuješ bez DPH a daň odvede zákazník. Platí jen mezi plátci DPH v Česku ' +
  'a jen pro plnění podle § 92b až 92f zákona o DPH, třeba stavební a montážní práce. Jestli sem tvoje plnění patří, ' +
  'ověř s účetní.';
const RAISED_HINT =
  'Některé položky vznikly bez DPH, proto teď mají místo 0 % sazbu 21 %. Zkontroluj sazby i ceny, ceny jsou teď ' +
  'bez DPH.';
const UNKNOWN_ZERO_HINT = 'Uložená položka měla sazbu 0 %. Zkontroluj, jestli je správná.';
const MIGRATED_ZERO_HINT =
  'Položky převedené z Invokitu mají sazbu 0 %, protože Invokit sazby DPH neznal. Zkontroluj sazby i ceny, ceny ' +
  'jsou bez DPH.';
const norm = (text: string) => text.trim().toLowerCase();
const DELETED_ELSEWHERE =
  'Tuhle fakturu mezitím smazala jiná záložka. Co máš ve formuláři, zůstává: když fakturu uložíš, vrátí se mezi uložené.';

interface ItemRowProps {
  item: InvoiceItem;
  index: number;
  vatPayer: boolean;
  removable: boolean;
  catalog: CatalogItem[];
  onChange: (changes: Partial<InvoiceItem>) => void;
  /** The user chose a catalog item, or left the field with another one's name in it. */
  onPick: (description: string, entry: CatalogItem, leaving: boolean) => void;
  onRemove: () => void;
  /** A save problem of this row, shown under its description. */
  error: string | null;
}

function ItemRow({ item, index, vatPayer, removable, catalog, onChange, onPick, onRemove, error }: ItemRowProps) {
  /** The name the field was entered with, or the one chosen since; null outside a visit of the field. */
  const enteredName = useRef<string | null>(null);
  const catalogEntry = (description: string) => catalog.find((entry) => norm(entry.description) === norm(description));

  // Typing never picks: a name typed through, or a typo taken back, would overwrite the row's rate and price.
  const changeDescription = (description: string, event: Event) => {
    // A choice from the datalist is not typing: a plain Event, or an InputEvent that replaces the text.
    const chosen = !(event instanceof InputEvent) || !event.inputType || event.inputType === 'insertReplacementText';
    const entry = chosen ? catalogEntry(description) : undefined;
    if (!entry) return onChange({ description });
    enteredName.current = norm(description);
    onPick(description, entry, false);
  };

  const leaveDescription = (input: HTMLInputElement) => {
    // A switch to another window blurs a field that stays the active one: the user is still typing in it.
    if (document.activeElement === input) return;
    const entered = enteredName.current;
    enteredName.current = null;
    if (entered === null || norm(item.description) === entered) return;
    const entry = catalogEntry(item.description);
    if (entry) onPick(item.description, entry, true);
  };

  const changeVat = (value: string) => {
    const vatRate = parseVatTreatment(value);
    if (vatRate !== null) onChange({ vatRate });
  };

  return (
    <li className="item">
      <Field label="Popis" htmlFor={`i-desc-${item.id}`} className="item__desc" error={error}>
        <input
          id={`i-desc-${item.id}`}
          className="input"
          placeholder="Co fakturuješ"
          list={CATALOG_LIST}
          maxLength={LIMITS.text}
          value={item.description}
          onFocus={() => (enteredName.current ??= norm(item.description))}
          onChange={(event) => changeDescription(event.target.value, event.nativeEvent)}
          onBlur={(event) => leaveDescription(event.target)}
        />
      </Field>
      <Field label="Množství" htmlFor={`i-qty-${item.id}`}>
        <DecimalInput
          id={`i-qty-${item.id}`}
          value={item.quantity}
          format={formatQuantity}
          parse={parseItemQuantity}
          onCommit={(quantity) => onChange({ quantity })}
          invalidHint="Zadej číslo do 1 000 000, nejvýš 6 desetinných míst."
        />
      </Field>
      <Field label="Jednotka" htmlFor={`i-unit-${item.id}`}>
        <input
          id={`i-unit-${item.id}`}
          className="input"
          maxLength={LIMITS.text}
          value={item.unit}
          onChange={(event) => onChange({ unit: event.target.value })}
        />
      </Field>
      <Field label={vatPayer ? 'Cena bez DPH' : 'Cena za jednotku'} htmlFor={`i-price-${item.id}`}>
        <DecimalInput
          id={`i-price-${item.id}`}
          value={item.unitPriceCents}
          format={centsToInput}
          parse={parseItemPrice}
          onCommit={(unitPriceCents) => onChange({ unitPriceCents })}
          invalidHint="Zadej částku do 1 000 000 000 Kč, nejvýš 2 desetinná místa."
        />
      </Field>
      {vatPayer ? (
        <Field label="DPH" htmlFor={`i-vat-${item.id}`}>
          <select
            id={`i-vat-${item.id}`}
            className="input"
            value={item.vatRate}
            onChange={(event) => changeVat(event.target.value)}
          >
            {VAT_TREATMENTS.map((treatment) => (
              <option key={treatment} value={treatment}>
                {vatLabel(treatment)}
                {treatment === 'reverseCharge' ? ' (daň odvede zákazník)' : ''}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field
        label="Sleva"
        htmlFor={`i-discount-${item.id}`}
        className="item__discount"
        hint={vatPayer ? PAYER_DISCOUNT_HINT : undefined}
        error={itemDiscountProblem(item)}
      >
        <DiscountInput
          id={`i-discount-${item.id}`}
          value={item.discount}
          kindLabel="Typ slevy"
          onChange={(discount) => onChange({ discount })}
        />
      </Field>
      <div className="item__total">
        <span>Celkem</span>
        <strong>{formatCzk(itemTotalCents(item))}</strong>
      </div>
      <button
        type="button"
        className="icon-btn item__remove"
        aria-label={`Odebrat položku ${index + 1}`}
        title="Odebrat položku"
        disabled={!removable}
        onClick={onRemove}
      >
        <IconTrash />
      </button>
    </li>
  );
}

interface EditorProblem {
  message: string;
  /** The id of the element to mark and focus. */
  targetId: string;
}

function problemTarget(problem: InvoiceProblem, firstItemId: string): string {
  switch (problem.field) {
    case 'supplier':
      return 'supplier-notice';
    case 'customerName':
    case 'customer':
      return 'c-name';
    case 'customerDic':
      return 'c-dic';
    case 'items':
      return `i-desc-${firstItemId}`;
    case 'item':
      return `i-desc-${problem.itemId ?? firstItemId}`;
    case 'itemDiscount':
      return `i-discount-${problem.itemId ?? firstItemId}`;
    case 'discount':
      return 'f-discount';
    case 'total':
      return 'items-sum';
    case 'number':
      return 'f-number';
    case 'variableSymbol':
      return 'f-vs';
    case 'issueDate':
      return 'f-issue';
    case 'dueDate':
      return 'f-due';
    case 'taxableSupplyDate':
      return 'f-duzp';
    case 'note':
      return 'f-note';
  }
}

/** No discount is a missing key, never an undefined one. */
function withDiscount<T extends { discount?: Discount }>(target: T, discount: Discount | undefined): T {
  const next = { ...target };
  if (discount) next.discount = discount;
  else delete next.discount;
  return next;
}

function changedItem(item: InvoiceItem, changes: Partial<InvoiceItem>): InvoiceItem {
  const next = withDiscount({ ...item, ...changes }, 'discount' in changes ? changes.discount : item.discount);
  // An edited amount is computed exactly again; the migrated v1 rounding applies to the unchanged line only.
  if ('quantity' in changes || 'unitPriceCents' in changes) delete next.legacyLineCents;
  return next;
}

export function InvoiceEditor({ editId }: { editId?: string }) {
  const { data, dispatch, loadDraft, saveDraft } = useStore();
  const toast = useToast();
  const isNew = editId === undefined;
  const existing = isNew ? undefined : data.invoices.find((invoice) => invoice.id === editId);
  // Only an invoice that was missing when the editor opened is unknown. One that disappears later was deleted in
  // another tab: the form and what was typed stay, and saving puts the invoice back.
  const [missing] = useState(!isNew && !existing);
  const deletedElsewhere = !isNew && !missing && !existing;
  const [initial] = useState<Invoice>(() => {
    if (existing) return structuredClone(existing);
    const stored = loadDraft();
    if (stored) return refreshDraft(stored, data, todayIso());
    const blank = createBlankInvoice(data, todayIso(), newRowId);
    // Another tab can have saved or discarded the draft this one marked.
    raisedInvoices.delete(NEW_INVOICE_DRAFT);
    return blank;
  });
  const [form, setForm] = useState(initial);
  const [raisedBefore, setRaisedBefore] = useState(() =>
    raisedInvoices.has(isNew ? NEW_INVOICE_DRAFT : copyKey(initial)),
  );
  const [unknownZero, setUnknownZero] = useState(false);
  /** Rows whose rate the user chose, or filled from a saved item: nothing asks about their migrated 0 % any more. */
  const [answered, setAnswered] = useState<ReadonlyMap<string, 'chosen' | 'picked'>>(() => new Map());
  /** The hints under the items as they were, kept while the mouse press that left a field lasts. */
  const [heldHints, setHeldHints] = useState<{ reverse: string | null; zero: string } | null>(null);
  const [mobileView, setMobileView] = useState<'form' | 'preview'>('form');
  const [problem, setProblem] = useState<EditorProblem | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const ares = useAresLookup();
  // A new invoice takes the supplier profile as it is now. An issued one keeps its own snapshot (VAT status, bank
  // account, notes); only the details it lacks to name its supplier are filled in from the profile.
  const profile = savedProfile(data);
  const supplier = isNew ? snapshotOf(profile) : completeSupplierSnapshot(form.supplier, profile);
  // Derived, never stored by an effect: a tab in the background must not write the draft when the profile changes.
  const draft = isNew ? adoptSupplier(form, supplier) : form;
  const raising = isNew && raisesFilledRate(form.items, form.supplier.vatPayer, supplier.vatPayer);
  // A reloaded new invoice has lost `unknownZero`, so the question is also read off its rows. A row that still asks
  // as migrated, or whose rate the user chose, does not ask a second time.
  const savedZero = useMemo(() => {
    if (!isNew || !supplier.vatPayer) return false;
    const rows = draft.items.filter((item) =>
      answered.has(item.id) ? answered.get(item.id) === 'picked' : !isUncheckedZero(item),
    );
    return asksAboutSavedZero(rows, data.items, data.invoices);
  }, [isNew, supplier.vatPayer, draft.items, answered, data.items, data.invoices]);
  const answer = (id: string, how: 'chosen' | 'picked') => setAnswered((before) => new Map(before).set(id, how));
  // The stored draft cannot keep `answered`; new ids say the same after a reload. The form keeps its ids (row keys).
  const storeDraft = useCallback(
    (current: Invoice) => saveDraft({ ...current, items: withCheckedRows(current.items, newRowId, answered) }),
    [saveDraft, answered],
  );
  const rememberRaised = () => {
    setRaisedBefore(true);
    if (isNew) raisedInvoices.add(NEW_INVOICE_DRAFT);
  };
  const setDraft = (change: (current: Invoice) => Invoice) => {
    setProblem(null);
    if (raising) rememberRaised();
    setForm((current) => change(isNew ? adoptSupplier(current, supplier) : current));
  };
  const heading = isNew ? 'Nová faktura' : `Úprava faktury ${existing?.number ?? draft.number}`;
  useDocumentTitle(missing ? 'Faktura nenalezena' : heading);

  // The unsaved new invoice survives a reload once the user changed something (this visit only while it cannot be
  // written to the browser).
  useEffect(() => {
    if (isNew && form !== initial) storeDraft(form);
  }, [isNew, form, initial, storeDraft]);

  // A refused save points at its field: marked, announced and focused.
  useEffect(() => {
    if (problem) document.getElementById(problem.targetId)?.focus();
  }, [problem]);

  if (missing) return <NotFound />;

  const supplierFilledIn = !isNew && supplier !== draft.supplier;
  // Likewise the look: a new invoice takes accent, logo and footer from the profile and only its template from the
  // editor; an issued one keeps its own look, of which only the template can be changed here.
  const appearance = isNew
    ? { ...(profile?.appearance ?? defaultAppearance()), template: draft.appearance.template }
    : draft.appearance;
  const invoice: Invoice =
    supplier === draft.supplier && appearance === draft.appearance ? draft : { ...draft, supplier, appearance };
  const supplierComplete = isCompleteSupplier(invoice.supplier);
  const customers = [...data.customers].sort(byName);
  const catalog = [...data.items].sort(byDescription);
  const errorFor = (targetId: string) => (problem?.targetId === targetId ? problem.message : null);
  const vatPayer = invoice.supplier.vatPayer;
  const reverseCharge = usesReverseCharge(invoice);
  const account = invoice.supplier.bankAccount.trim();
  const totals = invoiceTotals(invoice);
  const term = diffDays(invoice.issueDate, invoice.dueDate);
  const { customer } = invoice;

  const patch = (changes: Partial<Invoice>) => setDraft((current) => ({ ...current, ...changes }));
  // A change by the user is newer than a lookup still running, so it drops the lookup.
  const patchCustomer = (changes: Partial<Party>) => {
    ares.reset();
    setDraft((current) => ({ ...current, customer: { ...current.customer, ...changes } }));
  };
  const lookUpCustomer = () =>
    ares.start(customer.ico, {
      showsDic: true,
      // This closure can hold the supplier from before the lookup: adopting it would flip the VAT status back.
      fill: (party) => {
        setProblem(null);
        setForm((current) => ({ ...current, customer: party }));
      },
    });
  const patchItem = (id: string, changes: Partial<InvoiceItem>) =>
    setDraft((current) => ({
      ...current,
      items: current.items.map((item) => (item.id === id ? changedItem(item, changes) : item)),
    }));

  const hints = {
    reverse: reverseCharge ? REVERSE_CHARGE_HINT : null,
    zero: [
      raisedBefore || raising ? RAISED_HINT : null,
      unknownZero || savedZero ? UNKNOWN_ZERO_HINT : null,
      asksToCheckZero({ ...invoice, items: invoice.items.filter((item) => !answered.has(item.id)) })
        ? MIGRATED_ZERO_HINT
        : null,
    ]
      .filter(Boolean)
      .join(' '),
  };
  const shownHints = heldHints ?? hints;

  const pickItem = (id: string, description: string, entry: CatalogItem, leaving: boolean) => {
    if (leaving && afterPress(() => setHeldHints(null))) setHeldHints(hints);
    let { vatRate } = entry;
    if (vatPayer && vatRate === 0) {
      const origin = zeroRateOrigin(entry, data.invoices);
      if (origin === 'nonPayer') {
        vatRate = defaultVatRate(true);
        rememberRaised();
      } else if (origin === 'unknown') {
        setUnknownZero(true);
      }
    }
    answer(id, 'picked');
    patchItem(id, { description, unit: entry.unit, unitPriceCents: entry.unitPriceCents, vatRate });
  };

  const changeNumber = (number: string) => {
    // The variable symbol follows the number until the user types their own.
    const vsIsAuto = draft.variableSymbol === variableSymbolFor(draft.number);
    patch({ number, ...(vsIsAuto ? { variableSymbol: variableSymbolFor(number) } : {}) });
  };

  const changeIssueDate = (issueDate: string) => {
    if (!issueDate) return;
    const supplyFollows = draft.taxableSupplyDate === draft.issueDate;
    patch({
      issueDate,
      dueDate: addDays(issueDate, Math.max(0, term || 0)),
      ...(supplyFollows ? { taxableSupplyDate: issueDate } : {}),
    });
  };

  /**
   * Validates and saves; returns null (after a Czech message) when the invoice cannot be saved, also when the store
   * rejects it. `stored` is false when the invoice is kept for this visit only (saving off, write refused, storage
   * blocked).
   */
  const commit = (): { invoice: Invoice; stored: boolean } | null => {
    const takenIds = new Set(data.invoices.map((i) => i.id));
    const id = isNew && takenIds.has(invoice.id) ? uniqueInvoiceId(invoice.number, takenIds) : invoice.id;
    const toSave = { ...invoice, id };
    const invalidNumber = formRef.current?.querySelector<HTMLElement>('[data-invalid-number]');
    const found = findInvoiceProblem(toSave);
    const refuse = (next: EditorProblem) => {
      setMobileView('form');
      setProblem(next);
      return null;
    };
    // The data leaves no room for the invoice, mostly because another tab stored one with this number meanwhile.
    // That tab's save also removed the draft all tabs share, so the new invoice is written back as the draft:
    // reloaded before the next keystroke, this tab opens it again.
    const unstorable = (message: string) => {
      if (isNew) storeDraft(draft);
      // The stored draft has the raised rates, so reopening it cannot tell they were raised.
      if (raising) rememberRaised();
      return refuse({ message, targetId: message.startsWith('Faktura s číslem') ? 'f-number' : 'items-sum' });
    };
    const stored = saveProblem(data, toSave, isNew);
    if (invalidNumber) {
      const message =
        invalidNumber.id === 'f-discount' ? 'Oprav slevu z celé faktury.' : 'Oprav zvýrazněné číslo u položky.';
      return refuse({ message, targetId: invalidNumber.id });
    }
    if (found) return refuse({ message: found.message, targetId: problemTarget(found, draft.items[0]?.id ?? '') });
    if (stored) return unstorable(stored);
    // Saving in the editor answers the question about migrated 0 %. The new row ids go only into the saved invoice:
    // a refused save keeps the form's, which the problem targets and the draft use.
    const checked = vatPayer ? { ...toSave, items: withCheckedRows(toSave.items, newRowId) } : toSave;
    const done = dispatch({ type: 'invoice/save', invoice: checked, now: new Date().toISOString(), create: isNew });
    // Nothing was saved, so the form stays.
    if (done.result === 'rejected') return unstorable(done.reason);
    // An answer during the print dialog would change the form and so store the saved invoice as a draft again.
    ares.reset();
    if (isNew) {
      saveDraft(null);
      raisedInvoices.delete(NEW_INVOICE_DRAFT);
    }
    // An edited copy is checked now.
    raisedInvoices.delete(copyKey(initial));
    return { invoice: checked, stored: done.result === 'stored' };
  };

  const save = () => {
    const done = commit();
    if (!done) return;
    const saved = done.invoice;
    if (done.stored) {
      toast(`Faktura ${saved.number} je uložená. Hlídám ji do ${formatCzechDate(saved.dueDate)}.`, 'happy');
    } else {
      toast(notStored(`faktura ${saved.number} zůstane`));
    }
    navigate({ name: 'faktura', id: saved.id });
  };

  const downloadPdf = () => {
    const done = commit();
    if (!done) return;
    if (!done.stored) toast(notStored(`faktura ${done.invoice.number} zůstane`));
    // Print uses @media print in app.css: only the invoice paper goes to the printer or the PDF.
    printInvoice(done.invoice.number);
    navigate({ name: 'faktura', id: done.invoice.id });
  };

  const discard = () => {
    ares.reset();
    if (isNew) {
      saveDraft(null);
      raisedInvoices.delete(NEW_INVOICE_DRAFT);
    }
    // An invoice deleted in another tab has no detail to go back to.
    navigate(existing ? { name: 'faktura', id: invoice.id } : { name: 'faktury' });
  };

  return (
    <div className="page container">
      <header className="page__head">
        <div>
          <h1>{heading}</h1>
          <p className="page__lead">
            {supplierFilledIn
              ? 'Chybějící údaje dodavatele se doplní z nastavení. DPH, účet a poznámky zůstávají jako při vystavení.'
              : !isNew
                ? 'Dodavatel, DPH a účet zůstávají tak, jak byly při vystavení.'
                : 'Vpravo vidíš fakturu tak, jak půjde do tisku. Mění se, jak píšeš.'}
          </p>
        </div>
        <div className="page__actions">
          <button
            type="button"
            className="btn btn--outline"
            onClick={downloadPdf}
            title="Otevře tisk, kde zvolíš Uložit jako PDF."
          >
            <IconDownload size={18} />
            Stáhnout PDF
          </button>
          <button type="button" className="btn btn--primary" onClick={save}>
            Uložit fakturu
          </button>
        </div>
      </header>

      <div className="segmented editor__switch" role="group" aria-label="Zobrazení">
        <button type="button" aria-pressed={mobileView === 'form'} onClick={() => setMobileView('form')}>
          Formulář
        </button>
        <button type="button" aria-pressed={mobileView === 'preview'} onClick={() => setMobileView('preview')}>
          Náhled
        </button>
      </div>

      <div className={`editor editor--${mobileView}`}>
        <form ref={formRef} className="editor__form" onSubmit={(event) => event.preventDefault()} noValidate>
          <div className="form-problem" role="alert">
            {problem ? problem.message : null}
          </div>
          {deletedElsewhere ? (
            <div className="notice" role="alert">
              {DELETED_ELSEWHERE}
            </div>
          ) : null}
          {!supplierComplete ? (
            <div
              id="supplier-notice"
              className={`notice${problem?.targetId === 'supplier-notice' ? ' notice--error' : ''}`}
              tabIndex={-1}
            >
              Na faktuře chybí tvoje údaje: jméno nebo název, adresa a IČO
              {invoice.supplier.vatPayer ? ', u plátce DPH i DIČ' : ''}.{' '}
              <a href={toHash({ name: 'nastaveni' })}>Doplň je v nastavení</a>.
            </div>
          ) : null}
          <section className="card">
            <h2 className="card__title">Odběratel</h2>
            {customers.length > 0 ? (
              <Field label="Vybrat uloženého odběratele" htmlFor="c-past">
                <select
                  id="c-past"
                  className="input"
                  value=""
                  onChange={(event) => {
                    const picked = customers[Number(event.target.value)];
                    if (picked) patchCustomer({ ...picked });
                  }}
                >
                  <option value="">Vybrat ze seznamu</option>
                  {customers.map((saved, index) => (
                    <option key={`${saved.ico}-${saved.name}`} value={index}>
                      {saved.name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}

            <div className="grid-2">
              <Field
                label="IČO (nepovinné)"
                htmlFor="c-ico"
                hint={
                  customer.ico && !isValidIco(customer.ico)
                    ? 'IČO neprošlo kontrolou. U zahraničního odběratele to nevadí.'
                    : undefined
                }
              >
                <input
                  id="c-ico"
                  className="input"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={LIMITS.text}
                  value={customer.ico}
                  onChange={(event) => patchCustomer({ ico: event.target.value })}
                  onKeyDown={(event) => onEnter(event, lookUpCustomer)}
                />
              </Field>
              <AresLookup id="c-ares" state={ares.state} onStart={lookUpCustomer} />
              <Field label="Název nebo jméno" htmlFor="c-name" className="span-2" error={errorFor('c-name')}>
                <input
                  id="c-name"
                  className="input"
                  maxLength={LIMITS.text}
                  value={customer.name}
                  onChange={(event) => patchCustomer({ name: event.target.value })}
                />
              </Field>
              <Field label="Ulice a číslo" htmlFor="c-street" className="span-2">
                <input
                  id="c-street"
                  className="input"
                  maxLength={LIMITS.text}
                  value={customer.street}
                  onChange={(event) => patchCustomer({ street: event.target.value })}
                />
              </Field>
              <Field label="PSČ" htmlFor="c-zip">
                <input
                  id="c-zip"
                  className="input"
                  inputMode="numeric"
                  maxLength={LIMITS.text}
                  value={customer.zip}
                  onChange={(event) => patchCustomer({ zip: event.target.value })}
                />
              </Field>
              <Field label="Město" htmlFor="c-city">
                <input
                  id="c-city"
                  className="input"
                  maxLength={LIMITS.text}
                  value={customer.city}
                  onChange={(event) => patchCustomer({ city: event.target.value })}
                />
              </Field>
              <Field
                label={reverseCharge ? 'DIČ' : 'DIČ (nepovinné)'}
                htmlFor="c-dic"
                error={errorFor('c-dic')}
                hint={customer.dic && !isValidDic(customer.dic) ? 'České DIČ má tvar CZ a 8 až 10 číslic.' : undefined}
              >
                <input
                  id="c-dic"
                  className="input"
                  maxLength={LIMITS.text}
                  value={customer.dic}
                  onChange={(event) => patchCustomer({ dic: event.target.value })}
                />
              </Field>
            </div>
          </section>

          <section className="card">
            <h2 className="card__title">Položky</h2>
            <datalist id={CATALOG_LIST}>
              {catalog.map((entry) => (
                <option key={entry.description} value={entry.description} />
              ))}
            </datalist>
            <ul className={`items${vatPayer ? ' items--vat' : ''}`}>
              {draft.items.map((item, index) => (
                <ItemRow
                  key={item.id}
                  item={item}
                  index={index}
                  vatPayer={vatPayer}
                  removable={draft.items.length > 1}
                  catalog={catalog}
                  error={errorFor(`i-desc-${item.id}`)}
                  onChange={(changes) => {
                    if ('vatRate' in changes) answer(item.id, 'chosen');
                    patchItem(item.id, changes);
                  }}
                  onPick={(description, entry, leaving) => pickItem(item.id, description, entry, leaving)}
                  onRemove={() => patch({ items: draft.items.filter((other) => other.id !== item.id) })}
                />
              ))}
            </ul>
            {vatPayer ? (
              <p className="field__hint" role="status">
                {shownHints.reverse}
              </p>
            ) : null}
            {vatPayer ? (
              <p className="field__hint" role="status">
                {shownHints.zero}
              </p>
            ) : null}
            <Field
              label="Sleva z celé faktury (nepovinné)"
              htmlFor="f-discount"
              className="items__discount"
              hint={vatPayer ? PAYER_DISCOUNT_HINT : undefined}
              error={invoiceDiscountProblem(invoice)}
            >
              <DiscountInput
                id="f-discount"
                value={draft.discount}
                kindLabel="Typ slevy z celé faktury"
                onChange={(discount) => setDraft((current) => withDiscount(current, discount))}
              />
            </Field>
            <div className="items__foot">
              <button
                type="button"
                className="btn btn--outline"
                disabled={draft.items.length >= LIMITS.itemsPerInvoice}
                onClick={() => patch({ items: [...draft.items, newItem(vatPayer, newRowId)] })}
              >
                <IconPlus size={18} />
                Přidat položku
              </button>
              <p
                id="items-sum"
                className={`items__sum${problem?.targetId === 'items-sum' ? ' items__sum--error' : ''}`}
                tabIndex={-1}
              >
                Celkem k úhradě <strong>{formatCzk(totals.totalCents)}</strong>
              </p>
            </div>
          </section>

          <section className="card">
            <h2 className="card__title">Termíny a platba</h2>
            <div className="grid-2">
              <Field label="Číslo faktury" htmlFor="f-number" error={errorFor('f-number')}>
                <input
                  id="f-number"
                  className="input"
                  maxLength={LIMITS.text}
                  value={draft.number}
                  onChange={(event) => changeNumber(event.target.value)}
                />
              </Field>
              <Field
                label="Variabilní symbol"
                htmlFor="f-vs"
                hint="Podle něj spáruješ platbu. Nejvýš 10 číslic."
                error={errorFor('f-vs')}
              >
                <input
                  id="f-vs"
                  className="input"
                  inputMode="numeric"
                  maxLength={10}
                  value={draft.variableSymbol}
                  onChange={(event) => patch({ variableSymbol: event.target.value.replace(/\D/g, '').slice(0, 10) })}
                />
              </Field>
              <Field label="Datum vystavení" htmlFor="f-issue" error={errorFor('f-issue')}>
                <input
                  id="f-issue"
                  className="input"
                  type="date"
                  value={draft.issueDate}
                  onChange={(event) => changeIssueDate(event.target.value)}
                />
              </Field>
              <Field label="Datum splatnosti" htmlFor="f-due" error={errorFor('f-due')}>
                <input
                  id="f-due"
                  className="input"
                  type="date"
                  min={draft.issueDate}
                  value={draft.dueDate}
                  onChange={(event) => event.target.value && patch({ dueDate: event.target.value })}
                />
              </Field>
              {vatPayer ? (
                <Field
                  label="Datum zdanitelného plnění (DUZP)"
                  htmlFor="f-duzp"
                  error={errorFor('f-duzp')}
                  className="span-2"
                  hint="Na daňovém dokladu je povinné. Obvykle je stejné jako datum vystavení."
                >
                  <input
                    id="f-duzp"
                    className="input"
                    type="date"
                    value={draft.taxableSupplyDate}
                    onChange={(event) => event.target.value && patch({ taxableSupplyDate: event.target.value })}
                  />
                </Field>
              ) : null}
            </div>
            <div className="terms" role="group" aria-label="Rychlá volba splatnosti">
              <span>Splatnost za</span>
              {TERMS.map((days) => (
                <button
                  key={days}
                  type="button"
                  className="filter"
                  aria-pressed={term === days}
                  onClick={() => patch({ dueDate: addDays(draft.issueDate, days) })}
                >
                  {days} dní
                </button>
              ))}
            </div>
            <Toggle
              checked={draft.showQr}
              onChange={(showQr) => patch({ showQr })}
              label="QR platba na faktuře"
              hint={
                account ? `Z účtu ${account}, částky a variabilního symbolu.` : 'Nejdřív doplň číslo účtu v nastavení.'
              }
            />
          </section>

          <section className="card">
            <h2 className="card__title">Poznámka</h2>
            <Field label="Text pod součtem (nepovinné)" htmlFor="f-note" error={errorFor('f-note')}>
              <textarea
                id="f-note"
                className="input textarea"
                rows={3}
                maxLength={LIMITS.note}
                value={draft.note}
                onChange={(event) => patch({ note: event.target.value })}
              />
            </Field>
          </section>

          <section className="card">
            <h2 className="card__title">Vzhled faktury</h2>
            <TemplatePicker
              name="f-template"
              legend="Šablona"
              value={invoice.appearance.template}
              onChange={(template) =>
                setDraft((current) => ({ ...current, appearance: { ...current.appearance, template } }))
              }
              hint={
                isNew
                  ? 'Barvu, logo a patičku vezme faktura z nastavení. Uložená faktura si vzhled pamatuje.'
                  : 'Barvu, logo a patičku si faktura pamatuje z doby uložení.'
              }
            />
          </section>

          <div className="editor__save">
            <button type="button" className="btn btn--primary btn--lg" onClick={save}>
              Uložit fakturu
            </button>
            <button type="button" className="btn btn--outline btn--lg" onClick={downloadPdf}>
              <IconDownload size={18} />
              Stáhnout PDF
            </button>
            <button type="button" className="btn btn--ghost" onClick={discard}>
              Zahodit změny
            </button>
            <p className="field__hint">Stáhnout PDF fakturu uloží a otevře tisk, kde zvolíš Uložit jako PDF.</p>
          </div>
        </form>

        <aside className="editor__preview" aria-label="Náhled faktury">
          <div className="editor__preview-head">
            <Eyes size={20} mood="read" variant="outline" />
            <span>Živý náhled</span>
          </div>
          <InvoicePaper invoice={invoice} logo={logoUrl(data.logos, invoice.appearance.logoId)} />
        </aside>
      </div>

      <AdSlot />
    </div>
  );
}
