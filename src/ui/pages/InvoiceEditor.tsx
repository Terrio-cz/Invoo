import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { editLock } from '../../domain/creditLock';
import { addDays, diffDays, formatCzechDate } from '../../domain/dates';
import type { Discount } from '../../domain/discount';
import { defaultAppearance } from '../../domain/invoiceAppearance';
import { isCreditNote, type CatalogItem, type Invoice, type InvoiceItem, type Party } from '../../domain/invoice';
import { uniqueInvoiceId } from '../../domain/invoiceNumber';
import { hasPricesWithVat, invoiceTotals } from '../../domain/invoiceTotals';
import { findInvoiceProblem, isCompleteSupplier, type InvoiceProblem } from '../../domain/invoiceValidation';
import { LIMITS } from '../../domain/limits';
import { logoUrl } from '../../domain/logos';
import { nameKey } from '../../domain/nameKey';
import { adoptSupplier, createBlankInvoice, newItem, refreshDraft } from '../../domain/newInvoice';
import { byDescription, byName, catalogPriceCents, saveProblem, zeroRateOrigin } from '../../domain/records';
import { customersNamed, detailsOwner, leftBehind, noDetails, takenOver } from '../../domain/savedCustomer';
import { completeSupplierSnapshot, savedProfile, snapshotOf } from '../../domain/supplierProfile';
import { asksToCheckZero, withCheckedRows, withQuestionsInIds, type RateQuestions } from '../../domain/uncheckedZero';
import { defaultVatRate, raisesFilledRate, usesReverseCharge } from '../../domain/vatTreatment';
import { newRowId, todayIso } from '../clock';
import { afterPress } from '../afterPress';
import { AdSlot } from '../components/AdSlot';
import { CustomerTray } from '../components/CustomerTray';
import { Eyes } from '../components/Eyes';
import { Field } from '../components/Field';
import { Grow } from '../components/Grow';
import { IconArrowLeft, IconPlus } from '../components/Icons';
import { InvoiceBar } from '../components/InvoiceBar';
import { InvoiceOptions } from '../components/InvoiceOptions';
import { InvoicePaper } from '../components/InvoicePaper';
import { LeaveDialog } from '../components/LeaveDialog';
import { ItemTray } from '../components/ItemTray';
import { NotFound } from '../components/NotFound';
import { SayItem } from '../components/SayItem';
import { useToast } from '../components/Toast';
import { Toggle } from '../components/Toggle';
import { printInvoice } from '../printInvoice';
import { copyKey, NEW_INVOICE_DRAFT, raisedInvoices } from '../raisedInvoices';
import { onEnter } from '../onEnter';
import { clickedPart, paperTarget } from '../paperMap';
import { useLoadHold } from '../linkedFileContext';
import { guardLeave, navigate, toHash } from '../router';
import { blankOf, tabThroughTray, type Blank } from '../sentenceTabs';
import { useStore } from '../StoreProvider';
import { notStored } from '../texts';
import { useAresLookup } from '../useAresLookup';
import { useDocumentTitle } from '../useDocumentTitle';
import { useTone } from '../useTone';
import { sumsWithVat, vatNote } from '../vatNote';
import { readWrittenZeros, writeWrittenZeros } from '../writtenZeros';

const TERMS = [7, 14, 30];
const CATALOG_LIST = 'catalog-items';
const REVERSE_CHARGE_HINT =
  'Přenesená daňová povinnost (PDP): fakturuješ bez DPH a daň odvede zákazník. Platí jen mezi plátci DPH v Česku ' +
  'a jen pro plnění podle § 92b až 92f zákona o DPH, třeba stavební a montážní práce. Jestli sem tvoje plnění patří, ' +
  'ověř s účetní.';
const raisedHint = (note: string) =>
  `Některé položky vznikly bez DPH, proto teď mají místo 0 % sazbu 21 %. Zkontroluj sazby i ceny, ceny jsou teď ${note}.`;
// One text for both origins: after a reload the row id says that the question is open, not where the 0 % came from.
const uncheckedZeroHint = (note: string) =>
  `Sazbu 0 % u některých položek Invoo převzalo z Invokitu nebo z uložené položky. Zkontroluj sazby i ceny, ceny jsou ${note}.`;
const DELETED_ELSEWHERE =
  'Tuhle fakturu mezitím smazala jiná záložka. Co máš ve formuláři, zůstává: když fakturu uložíš, vrátí se mezi uložené.';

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

const focusOn = (id: string) => document.getElementById(id)?.focus();

/** An item the sentence still misses something of. */
const hasGap = (item: InvoiceItem, emptyPrices: ReadonlySet<string>) =>
  emptyPrices.has(item.id) || item.description.trim() === '';

/** The content as text with its keys in one order: a key taken out and put back goes to the end, which is no change. */
const contentOf = (form: unknown) =>
  JSON.stringify(form, (_key, value: unknown) =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );

/** Prices without VAT are a missing key, so that the switch turned on and off again leaves no change. */
function withPricesWithVat(invoice: Invoice, pricesWithVat: boolean): Invoice {
  const next = { ...invoice };
  if (pricesWithVat) next.pricesWithVat = true;
  else delete next.pricesWithVat;
  return next;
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

/** The editor, or why the invoice cannot be edited. */
export function InvoiceEditor({ editId }: { editId?: string }) {
  const { data } = useStore();
  // Read once: a credit note issued in another tab later must not close an open form, saving refuses with the reason.
  const [locked] = useState(() => {
    const invoice = editId === undefined ? undefined : data.invoices.find(({ id }) => id === editId);
    const reason = invoice ? editLock(data.invoices, invoice) : null;
    return invoice && reason !== null ? { invoice, reason } : null;
  });
  return locked ? <LockedInvoice {...locked} /> : <EditorForm editId={editId} />;
}

function LockedInvoice({ invoice, reason }: { invoice: Invoice; reason: string }) {
  const what = isCreditNote(invoice) ? 'dobropis' : 'faktura';
  const title = what === 'dobropis' ? 'Tenhle dobropis nejde upravit' : 'Tuhle fakturu teď nejde upravit';
  useTone('calm');
  useDocumentTitle(title);
  return (
    <div className="page container">
      <h1>{title}</h1>
      <p>{reason}</p>
      <a className="back" href={toHash({ name: 'faktura', id: invoice.id })}>
        <IconArrowLeft size={20} />
        {what === 'dobropis' ? 'Zpátky na dobropis' : 'Zpátky na fakturu'}
      </a>
    </div>
  );
}

function EditorForm({ editId }: { editId?: string }) {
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
  /** The question about the 0 % of the rows picked or given a rate in this visit; any other row is read by its id. */
  const [questions, setQuestions] = useState<RateQuestions>(() => new Map());
  /** The hints under the items as they were, kept while the mouse press that left a field lasts. */
  const [heldHints, setHeldHints] = useState<{ reverse: string | null; zero: string } | null>(null);
  const [mobileView, setMobileView] = useState<'form' | 'preview'>('form');
  const [problem, setProblem] = useState<EditorProblem | null>(null);
  /** A field among the other options that was clicked on the paper. */
  const [pointed, setPointed] = useState<{ id: string } | null>(null);
  /** The rows whose price is empty, which is not a written 0: a described one cannot be saved. */
  const [emptyPrices, setEmptyPrices] = useState<ReadonlySet<string>>(() => {
    // A saved invoice says its 0 itself; only a row of it with no name is one still to be written.
    const written = isNew ? readWrittenZeros() : (item: InvoiceItem) => item.description.trim() !== '';
    const empty = initial.items.filter((item) => item.unitPriceCents === 0 && !written(item));
    return new Set(empty.map((item) => item.id));
  });
  const itemGap = (item: InvoiceItem) => hasGap(item, emptyPrices);
  const markPrice = (id: string, empty: boolean) =>
    setEmptyPrices((before) => {
      const next = new Set(before);
      if (empty) next.add(id);
      else next.delete(id);
      return next;
    });
  const [blank, setBlank] = useState<Blank>(() => {
    if (!isNew) return 'done';
    // Whoever comes with a part of the sentence written starts at the first gap.
    const { customer: to, items } = initial;
    if (to.name.trim() === '' || to.street.trim() === '') return 'customer';
    const gap = items.find((item) => itemGap(item));
    return gap ? `item:${gap.id}` : 'done';
  });
  const formRef = useRef<HTMLFormElement>(null);
  /** Where the user was heading, while they are asked about the changes of a saved invoice. */
  const [held, setHeld] = useState<{ go: () => void } | null>(null);
  /** The changes were saved or given up: what follows is no leaving to ask about. */
  const left = useRef(false);
  /** The name as the field was entered with, or as it was last left; null outside a visit of the field. */
  const enteredName = useRef<string | null>(null);
  const ares = useAresLookup();
  useTone(missing ? 'calm' : 'draft');
  // A new invoice takes the supplier profile as it is now. An issued one keeps its own snapshot (VAT status, bank
  // account, notes); only the details it lacks to name its supplier are filled in from the profile.
  const profile = savedProfile(data);
  const supplier = isNew ? snapshotOf(profile) : completeSupplierSnapshot(form.supplier, profile);
  // Derived, never stored by an effect: a tab in the background must not write the draft when the profile changes.
  const draft = isNew ? adoptSupplier(form, supplier) : form;
  const raising = isNew && raisesFilledRate(form.items, form.supplier.vatPayer, supplier.vatPayer);
  const setQuestion = (id: string, state: 'open' | 'answered') =>
    setQuestions((before) => new Map(before).set(id, state));
  // The stored draft cannot keep `questions`; its row ids say the same after a reload. The form keeps its ids (row
  // keys). A non-payer is asked nothing, so their rows stay as they are. The supplier is the stored one, never the
  // profile: a tab in the background must not write the draft when the profile changes.
  const storeDraft = useCallback(
    (current: Invoice) => {
      const items = current.supplier.vatPayer ? withQuestionsInIds(current.items, questions, newRowId) : current.items;
      saveDraft(items === current.items ? current : { ...current, items });
      // Marked under the ids the draft has, which a reload reads; `current` keeps the form's.
      writeWrittenZeros(
        items.filter((item, at) => item.unitPriceCents === 0 && !emptyPrices.has(current.items[at]?.id ?? '')),
      );
    },
    [saveDraft, questions, emptyPrices],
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

  // A new invoice keeps its draft; the changes of a saved one live only in this form.
  const changed = !isNew && !missing && contentOf(form) !== contentOf(initial);
  useLoadHold(changed);
  useEffect(() => {
    if (isNew || missing) return;
    return guardLeave((go) => {
      const unread = formRef.current?.querySelector('[data-invalid-number]');
      if (left.current || !(changed || unread)) return false;
      setHeld({ go });
      return true;
    });
  }, [isNew, missing, changed]);
  useEffect(() => {
    if (isNew || missing) return;
    const warn = (event: BeforeUnloadEvent) => {
      // A number that cannot be read is typed text too, though it never reaches the form's data.
      if (changed || formRef.current?.querySelector('[data-invalid-number]')) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isNew, missing, changed]);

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
  const withVat = hasPricesWithVat(invoice);
  const itemNote = (item: InvoiceItem) => (vatPayer ? vatNote(withVat, item.vatRate) : null);
  const sumNote = vatNote(sumsWithVat(invoice));
  const reverseCharge = usesReverseCharge(invoice);
  const account = invoice.supplier.bankAccount.trim();
  const totals = invoiceTotals(invoice);
  const term = diffDays(invoice.issueDate, invoice.dueDate);
  const { customer } = invoice;
  // Not said of an issued invoice nobody renamed: its customer may have been renamed in the saved ones since.
  const stale = isNew || customer.name !== initial.customer.name ? leftBehind(customer, customers) : null;

  const unpriced = draft.items.find((item) => emptyPrices.has(item.id) && item.description.trim() !== '');

  const patch = (changes: Partial<Invoice>) => setDraft((current) => ({ ...current, ...changes }));
  // A change by the user is newer than a lookup still running, so it drops the lookup.
  const patchCustomer = (changes: Partial<Party>) => {
    ares.reset();
    setDraft((current) => ({ ...current, customer: { ...current.customer, ...changes } }));
  };
  /** True once for a name changed since then: passing through the field changes nothing. */
  const nameChanged = () => {
    const name = nameKey(customer.name);
    if (enteredName.current === null || enteredName.current === name) return false;
    enteredName.current = name;
    return true;
  };
  /** A saved customer named by hand brings their details once the name is left. */
  const takeOverSaved = () => {
    if (!takenOver(customer, customers)) return;
    ares.reset();
    setDraft((current) => {
      const saved = takenOver(current.customer, customers);
      return saved ? { ...current, customer: { ...saved, name: current.customer.name } } : current;
    });
  };
  const newCustomer = () => {
    const saved = customersNamed(customers, customer.name).length > 0;
    const picked = saved || detailsOwner(customer, customers) !== null;
    flushSync(() => patchCustomer({ ...(saved ? { name: '' } : {}), ...(picked ? noDetails : {}) }));
    focusOn('c-ico');
  };
  const clearDetails = () => {
    flushSync(() => {
      patchCustomer(noDetails);
      setBlank('customer');
    });
    // The fields close when the name matches somebody saved by its part.
    (document.getElementById('c-ico') ?? document.getElementById('c-name'))?.focus();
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
      raisedBefore || raising ? raisedHint(sumNote) : null,
      asksToCheckZero(invoice, questions) ? uncheckedZeroHint(sumNote) : null,
    ]
      .filter(Boolean)
      .join(' '),
  };
  const shownHints = heldHints ?? hints;

  const pickItem = (id: string, description: string, entry: CatalogItem, leaving: boolean, unnamed: boolean) => {
    if (leaving && afterPress(() => setHeldHints(null))) setHeldHints(hints);
    let { vatRate } = entry;
    // Only a 0 % nobody confirmed leaves the question open; any other pick answers it for this row.
    let question: 'open' | 'answered' = 'answered';
    if (vatPayer && vatRate === 0) {
      const origin = zeroRateOrigin(entry, data.invoices);
      if (origin === 'nonPayer') {
        vatRate = defaultVatRate(true);
        rememberRaised();
      } else if (origin === 'unknown') {
        question = 'open';
      }
    }
    setQuestion(id, question);
    // The sentence asks for the price first: naming the item afterwards must not replace it.
    const typed = unnamed && !emptyPrices.has(id) ? draft.items.find((item) => item.id === id) : undefined;
    markPrice(id, false);
    const unitPriceCents = typed?.unitPriceCents ?? catalogPriceCents(entry, invoice);
    patchItem(id, { description, unit: entry.unit, unitPriceCents, vatRate });
  };

  /** Leads through the sentence: from this place to the next one, skipping items already written. */
  const goOn = (from: Blank) => {
    const { items } = draft;
    const first = from === 'customer' ? 0 : items.findIndex((item) => from === `item:${item.id}`) + 1;
    const next = from === 'due' ? undefined : items.slice(first).find((item) => itemGap(item));
    if (next) {
      flushSync(() => setBlank(`item:${next.id}`));
      focusOn(emptyPrices.has(next.id) ? `i-price-${next.id}` : `i-desc-${next.id}`);
      return;
    }
    const target = from === 'due' ? 'done' : 'due';
    flushSync(() => setBlank(target));
    focusOn(target === 'due' ? 'say-due' : 'save');
  };

  const addItem = () => {
    const item = newItem(vatPayer, newRowId);
    flushSync(() => {
      patch({ items: [...draft.items, item] });
      setBlank(`item:${item.id}`);
      markPrice(item.id, true);
    });
    focusOn(`i-price-${item.id}`);
  };

  const removeItem = (id: string) => {
    const at = draft.items.findIndex((item) => item.id === id);
    const left = draft.items.filter((item) => item.id !== id);
    const near = left[Math.max(0, at - 1)];
    if (!near) return;
    flushSync(() => {
      patch({ items: left });
      setBlank(`item:${near.id}`);
    });
    focusOn(`i-desc-${near.id}`);
  };

  /** The invoice itself is a map of the form: a click on a part of it opens what it says. A shortcut for the mouse. */
  const openFromPaper = (event: MouseEvent<HTMLElement>) => {
    const clicked = clickedPart(event.target as Element);
    const target = clicked && paperTarget(clicked, vatPayer, draft.items);
    if (!target) return;
    if (target === 'settings') {
      if (isNew) navigate({ name: 'nastaveni' });
      return;
    }
    const place = blankOf(target);
    flushSync(() => {
      setMobileView('form');
      if (place) setBlank(place);
      else setPointed({ id: target });
    });
    focusOn(target);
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
      setBlank((current) => blankOf(next.targetId) ?? current);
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
    if (unpriced) return refuse({ message: 'Oprav zvýrazněné číslo u položky.', targetId: `i-price-${unpriced.id}` });
    if (found) return refuse({ message: found.message, targetId: problemTarget(found, draft.items[0]?.id ?? '') });
    if (stored) return unstorable(stored);
    // Saving in the editor answers every open question about a 0 %. The new row ids go only into the saved invoice:
    // a refused save keeps the form's, which the problem targets and the draft use.
    const checked = vatPayer ? { ...toSave, items: withCheckedRows(toSave.items, newRowId) } : toSave;
    const done = dispatch({ type: 'invoice/save', invoice: checked, now: new Date().toISOString(), create: isNew });
    // Nothing was saved, so the form stays.
    if (done.result === 'rejected') return unstorable(done.reason);
    // An answer during the print dialog would change the form and so store the saved invoice as a draft again.
    ares.reset();
    if (isNew) {
      saveDraft(null);
      writeWrittenZeros([]);
      raisedInvoices.delete(NEW_INVOICE_DRAFT);
    }
    // An edited copy is checked now.
    raisedInvoices.delete(copyKey(initial));
    left.current = true;
    return { invoice: checked, stored: done.result === 'stored' };
  };

  /** Saves with every check of the button, then goes on; a refused invoice stays with its field shown. */
  const saveAndGo = (go: (saved: Invoice) => void) => {
    const done = commit();
    if (!done) return;
    const saved = done.invoice;
    if (done.stored) {
      toast(`Faktura ${saved.number} je uložená. Hlídám ji do ${formatCzechDate(saved.dueDate)}.`, 'happy');
    } else {
      toast(notStored(`faktura ${saved.number} zůstane`));
    }
    go(saved);
  };
  const save = () => saveAndGo((saved) => navigate({ name: 'faktura', id: saved.id }));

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
    left.current = true;
    if (isNew) {
      saveDraft(null);
      writeWrittenZeros([]);
      raisedInvoices.delete(NEW_INVOICE_DRAFT);
    }
    // An invoice deleted in another tab has no detail to go back to.
    navigate(existing ? { name: 'faktura', id: invoice.id } : { name: 'faktury' });
  };

  const known = customer.name.trim() !== '';
  const dueText = TERMS.includes(term) ? `${term} dnů` : formatCzechDate(invoice.dueDate);
  const said = known && draft.items.every((item) => !itemGap(item));
  /** Nothing is missing, so "Hotovo" will not be refused for a gap. */
  const complete = said && supplierComplete;
  const active = blank.startsWith('item:') && !draft.items.some((item) => blank === `item:${item.id}`) ? 'done' : blank;
  // The PDF is offered once saving would not be refused.
  const printable = !unpriced && findInvoiceProblem(invoice) === null;
  const paperPart = active.startsWith('item:') ? 'items' : active;

  return (
    <div className={`studio studio--sentence studio--${mobileView}${isNew ? '' : ' studio--saved'}`}>
      <form
        ref={formRef}
        className="studio__form"
        onSubmit={(event) => event.preventDefault()}
        onKeyDown={(event) => tabThroughTray(event, active)}
        noValidate
      >
        <h1 className="visually-hidden">{heading}</h1>
        <p className="studio__what">
          {isNew ? 'Nová faktura' : heading}
          {supplierFilledIn
            ? '. Chybějící údaje o tobě se doplní z nastavení, DPH a účet zůstávají jako při vystavení.'
            : !isNew
              ? '. Údaje o tobě, DPH i účet zůstávají jako při vystavení.'
              : null}
        </p>

        {/* The whole invoice is one sentence. */}
        <div className={`say${said ? ' say--complete' : ''}`}>
          <span className="say__word">Fakturuju </span>
          <Grow text={customer.name || 'komu'} className={active === 'customer' ? 'is-active' : ''}>
            <input
              id="c-name"
              className="input"
              aria-label="Komu fakturuješ, název nebo jméno"
              aria-invalid={errorFor('c-name') ? true : undefined}
              aria-describedby={errorFor('c-name') ? 'say-problem' : undefined}
              placeholder="komu"
              autoComplete="off"
              maxLength={LIMITS.text}
              value={customer.name}
              onFocus={() => {
                enteredName.current ??= nameKey(customer.name);
                setBlank('customer');
              }}
              onChange={(event) => patchCustomer({ name: event.target.value })}
              onBlur={(event) => {
                // A switch to another window blurs a field that stays the active one.
                if (document.activeElement === event.target) return;
                const changed = nameChanged();
                enteredName.current = null;
                if (changed && !afterPress(takeOverSaved)) takeOverSaved();
              }}
              onKeyDown={(event) => {
                // Before Tab looks for its next stop: the details decide what the tray shows.
                if (event.key === 'Tab' && nameChanged()) flushSync(takeOverSaved);
                onEnter(event, () => {
                  if (nameChanged()) flushSync(takeOverSaved);
                  goOn('customer');
                });
              }}
            />
          </Grow>{' '}
          {draft.items.map((item, index) => (
            <SayItem
              key={item.id}
              item={item}
              index={index}
              after={index === draft.items.length - 1 ? '.' : index === draft.items.length - 2 ? ' a' : ','}
              active={active === `item:${item.id}`}
              vatNote={itemNote(item)}
              catalog={catalog}
              catalogList={CATALOG_LIST}
              error={errorFor(`i-desc-${item.id}`)}
              onFocus={() => setBlank(`item:${item.id}`)}
              onNext={() => goOn(`item:${item.id}`)}
              priceEmpty={emptyPrices.has(item.id)}
              priceInvalid={errorFor(`i-price-${item.id}`) !== null}
              onPrice={(cents) => {
                markPrice(item.id, cents === '');
                patchItem(item.id, { unitPriceCents: cents === '' ? 0 : cents });
              }}
              onChange={(changes) => patchItem(item.id, changes)}
              onPick={(description, entry, leaving, unnamed) => pickItem(item.id, description, entry, leaving, unnamed)}
            />
          ))}
          <span className="say__word"> Peníze chci do </span>
          <span className="say__end">
            <button
              id="say-due"
              type="button"
              className={`blank${active === 'due' ? ' is-active' : ''}`}
              aria-expanded={active === 'due'}
              aria-controls="tray-due"
              aria-label={`Peníze chci do ${dueText}, změnit splatnost`}
              onClick={() => setBlank('due')}
              onFocus={() => setBlank('due')}
            >
              {dueText}
            </button>
            <span className="say__word">.</span>
          </span>
        </div>
        <datalist id={CATALOG_LIST}>
          {catalog.map((entry) => (
            <option key={entry.description} value={entry.description} />
          ))}
        </datalist>

        <div className="studio__problems">
          <div className="form-problem" id="say-problem" role="alert">
            {problem && problem.targetId !== 'supplier-notice' ? problem.message : null}
          </div>
          {deletedElsewhere ? (
            <div className="notice" role="alert">
              {DELETED_ELSEWHERE}
            </div>
          ) : null}
          {/* Said in every step: saved so, the details replace the customer they belong to. */}
          <div role="status">
            {stale ? (
              <p className="studio__left">
                <span>Adresa a IČO zůstaly od {stale.name.replace(/\.$/, '')}.</span>
                <button type="button" className="btn btn--light btn--sm" onClick={clearDetails}>
                  Vymazat je
                </button>
              </p>
            ) : null}
          </div>
          {!supplierComplete ? (
            <div
              id="supplier-notice"
              className={`notice notice--you${problem?.targetId === 'supplier-notice' ? ' notice--error' : ''}`}
              tabIndex={-1}
            >
              <span>
                <strong>Ještě chybíš ty.</strong> Jméno, adresu a IČO{invoice.supplier.vatPayer ? ' i DIČ' : ''} zadáš
                jednou a budou na každé faktuře.{isNew ? ' Rozepsaná faktura tu počká.' : ''}
              </span>
              <a className={`btn btn--sm ${said ? 'btn--primary' : 'btn--light'}`} href={toHash({ name: 'nastaveni' })}>
                Vyplnit moje údaje
              </a>
            </div>
          ) : null}
        </div>

        <div className="tray">
          <section hidden={active !== 'customer'} aria-label="Zákazník">
            <CustomerTray
              customer={customer}
              customers={customers}
              invoices={data.invoices}
              ares={ares.state}
              dicRequired={reverseCharge}
              dicError={errorFor('c-dic')}
              openFields={problem?.targetId === 'c-dic'}
              onChange={patchCustomer}
              onPick={(picked) => {
                flushSync(() => patchCustomer({ ...picked }));
                goOn('customer');
              }}
              onNew={newCustomer}
              onLookUp={lookUpCustomer}
            />
          </section>
          {draft.items.map((item, index) => (
            <section key={item.id} hidden={active !== `item:${item.id}`} aria-label={`Položka ${index + 1}`}>
              <ItemTray
                item={item}
                index={index}
                vatNote={itemNote(item)}
                removable={draft.items.length > 1}
                catalog={catalog}
                priceOf={(entry) => catalogPriceCents(entry, invoice)}
                priceEmpty={emptyPrices.has(item.id)}
                onChange={(changes) => {
                  if ('vatRate' in changes) setQuestion(item.id, 'answered');
                  patchItem(item.id, changes);
                }}
                onPick={(entry) => {
                  flushSync(() => pickItem(item.id, entry.description, entry, false, true));
                  focusOn(`i-qty-${item.id}`);
                }}
                onRemove={() => removeItem(item.id)}
              />
            </section>
          ))}
          <section hidden={active !== 'due'} id="tray-due" aria-label="Splatnost">
            <h2>Do kdy má zaplatit?</h2>
            <div className="terms" role="group" aria-label="Rychlá volba splatnosti">
              {TERMS.map((days) => (
                <button
                  key={days}
                  type="button"
                  className="term"
                  aria-pressed={term === days}
                  onClick={() => patch({ dueDate: addDays(draft.issueDate, days) })}
                >
                  <strong>{days} dní</strong>
                  <span>{formatCzechDate(addDays(draft.issueDate, days))}</span>
                </button>
              ))}
              <Field label="Jiný den" htmlFor="f-due" error={errorFor('f-due')} className="terms__other">
                <input
                  id="f-due"
                  className="input"
                  type="date"
                  min={draft.issueDate}
                  value={draft.dueDate}
                  onChange={(event) => event.target.value && patch({ dueDate: event.target.value })}
                />
              </Field>
            </div>
          </section>
          <section hidden={active !== 'done'} aria-label="Hotovo">
            <h2 className="tray__done">
              <Eyes size={34} mood={complete ? 'happy' : 'follow'} />
              {said ? 'Věta je celá' : 'Co chceš změnit?'}
            </h2>
            <p>
              {isNew
                ? supplierComplete
                  ? 'Podívej se na fakturu. Když sedí, dej Hotovo.'
                  : 'Zbývají jen tvoje údaje, vyplníš je jednou provždy.'
                : 'Klikni na to ve větě nebo přímo na faktuře.'}
            </p>
          </section>
          {vatPayer && active.startsWith('item:') ? (
            <Toggle
              checked={withVat}
              onChange={(on) => setDraft((current) => withPricesWithVat(current, on))}
              label="Ceny jsou včetně DPH"
              hint="Platí pro celou fakturu. Napsané částky zůstanou, DPH se spočítá z nich."
            />
          ) : null}
          <div className="tray__foot">
            {active === 'customer' || active === 'due' ? null : (
              <button
                type="button"
                className="btn btn--light"
                disabled={draft.items.length >= LIMITS.itemsPerInvoice}
                onClick={addItem}
              >
                <IconPlus size={18} />
                Přidat položku
              </button>
            )}
            {/* While there is only somebody to pick, the pick itself leads on. */}
            {active === 'done' || (active === 'customer' && !known && data.customers.length > 0) ? null : (
              <button
                type="button"
                className={`btn tray__next ${said ? 'btn--dark' : 'btn--primary'}`}
                onClick={() => goOn(active)}
              >
                Dál
              </button>
            )}
          </div>
        </div>
        {vatPayer ? (
          <p className="field__hint studio__hint" role="status">
            {shownHints.reverse}
          </p>
        ) : null}
        {vatPayer ? (
          <p className="field__hint studio__hint" role="status">
            {shownHints.zero}
          </p>
        ) : null}
        {account || !supplierComplete ? null : (
          <p className="notice">
            {isNew ? (
              <>
                Na faktuře chybí číslo účtu. <a href={toHash({ name: 'nastaveni' })}>Doplň ho v nastavení</a>.
              </>
            ) : (
              'Na faktuře chybí číslo účtu. Vystavená faktura si nechává účet, se kterým byla vystavena.'
            )}
          </p>
        )}

        <InvoiceOptions
          invoice={invoice}
          draft={draft}
          isNew={isNew}
          problem={problem}
          pointed={pointed}
          onChange={setDraft}
          onDiscount={(discount) => setDraft((current) => withDiscount(current, discount))}
        />

        <button type="button" className="btn btn--ghost studio__discard" onClick={discard}>
          {isNew ? 'Zahodit rozepsanou fakturu' : 'Zahodit změny'}
        </button>
        <InvoiceBar
          totalCents={totals.totalCents}
          sumError={problem?.targetId === 'items-sum'}
          view={mobileView}
          printable={printable}
          complete={complete}
          onView={setMobileView}
          onPdf={downloadPdf}
          onSave={save}
        />
      </form>

      <aside className="studio__desk" aria-label="Náhled faktury">
        {/* The keyboard has the same places in the sentence and among the options. */}
        <div className="studio__paper" data-part={paperPart} onClick={openFromPaper}>
          <InvoicePaper invoice={invoice} logo={logoUrl(data.logos, invoice.appearance.logoId)} />
        </div>
        <p className="studio__tip">Klikni na fakturu tam, kde chceš něco změnit.</p>
      </aside>

      {held ? (
        <LeaveDialog
          title={`Uložit změny faktury ${existing?.number ?? draft.number}?`}
          saveLabel="Uložit změny"
          onStay={() => setHeld(null)}
          onDiscard={() => {
            ares.reset();
            left.current = true;
            setHeld(null);
            held.go();
          }}
          onSave={() => {
            setHeld(null);
            saveAndGo(held.go);
          }}
        />
      ) : null}

      <AdSlot />
    </div>
  );
}
