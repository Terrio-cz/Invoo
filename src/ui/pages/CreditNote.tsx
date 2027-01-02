import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { creditsOf } from '../../domain/creditBalance';
import {
  buildCreditNote,
  CREDIT_REASON,
  creditRequest,
  findCreditProblem,
  remainingToCredit,
  type CreditField,
  type CreditRequest,
} from '../../domain/creditNote';
import { formatCzechDate, isIsoDate } from '../../domain/dates';
import type { Invoice, VatTreatment } from '../../domain/invoice';
import { markDateProblem } from '../../domain/invoiceMark';
import { nextCreditNumber } from '../../domain/invoiceNumber';
import { hasPricesWithVat, invoiceTotals } from '../../domain/invoiceTotals';
import { LIMITS } from '../../domain/limits';
import { logoUrl } from '../../domain/logos';
import { formatCzk } from '../../domain/money';
import type { AppData } from '../../storage/appData';
import { applyAppAction } from '../../storage/appReducer';
import { todayIso } from '../clock';
import { creditSentence } from '../creditSentence';
import { Clouds } from '../components/Clouds';
import { Field } from '../components/Field';
import { IconArrowLeft } from '../components/Icons';
import { InvoicePaper } from '../components/InvoicePaper';
import { More } from '../components/More';
import { NotFound } from '../components/NotFound';
import { useToast } from '../components/Toast';
import { useLoadHold } from '../linkedFileContext';
import { onEnter } from '../onEnter';
import { navigate, toHash } from '../router';
import { sentenceAmount } from '../sentenceAmount';
import { useStore } from '../StoreProvider';
import { withStoredNote } from '../texts';
import { useDocumentTitle } from '../useDocumentTitle';
import { useTone } from '../useTone';
import { amountId, CreditAmounts } from './CreditAmounts';

const REASONS = {
  rest: [CREDIT_REASON.rest, 'Chyba na faktuře', 'Vrácení zboží'],
  part: [CREDIT_REASON.part, 'Reklamace', 'Vrácení části zboží'],
};

interface Refusal {
  message: string;
  field: CreditField | 'paidDate';
  /** The field to mark and focus; null says it beside the button. */
  target: string | null;
}

const TARGETS: Record<Exclude<CreditField, 'original' | 'amount' | 'correctionDate'>, string> = {
  reason: 'credit-reason',
  number: 'credit-number',
  issueDate: 'credit-issue',
};

const later = (a: string, b: string) => (a > b ? a : b);
const earlier = (a: string, b: string) => (a < b ? a : b);

function Back({ id }: { id: string }) {
  return (
    <a className="back" href={toHash({ name: 'faktura', id })}>
      <IconArrowLeft size={20} />
      Zpátky na fakturu
    </a>
  );
}

/** A document no credit note can be issued for. */
function Refused({ id, message }: { id: string; message: string }) {
  return (
    <div className="page container">
      <Back id={id} />
      <h1>Dobropis teď vystavit nejde</h1>
      <p>{message}</p>
    </div>
  );
}

/** Issuing a credit note for the invoice with this id: everything is prefilled, one button does it. */
export function CreditNote({ id }: { id: string }) {
  const { data } = useStore();
  useTone('draft');
  // Read once: what is wrong with the invoice itself shows up front, what changes later is said by the button.
  const [opened] = useState(() => {
    const original = data.invoices.find((invoice) => invoice.id === id);
    if (!original) return null;
    const problem = findCreditProblem(data, creditRequest(original, data, todayIso()));
    return { number: original.number, refusal: problem?.field === 'original' ? problem.message : null };
  });
  useDocumentTitle(opened ? `Dobropis k faktuře ${opened.number}` : 'Faktura nenalezena');
  if (!opened) return <NotFound />;
  if (opened.refusal !== null) return <Refused id={id} message={opened.refusal} />;
  return <CreditForm id={id} />;
}

function CreditForm({ id }: { id: string }) {
  const { data, dispatch, latest } = useStore();
  const toast = useToast();
  const today = todayIso();
  const [paidNow, setPaidNow] = useState(false);
  const [paidDate, setPaidDate] = useState(today);
  const [part, setPart] = useState(false);
  const [entered, setEntered] = useState<Partial<Record<VatTreatment, number>>>({});
  const [unreadable, setUnreadable] = useState<ReadonlySet<VatTreatment>>(() => new Set());
  // Null follows the prefilled value, so an untouched number moves with the issue year.
  const [typedReason, setReason] = useState<string | null>(null);
  const [typedNumber, setNumber] = useState<string | null>(null);
  const [typedIssue, setIssueDate] = useState<string | null>(null);
  const [typedCorrection, setCorrectionDate] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [changed, setChanged] = useState(false);
  /** The data as it was when the button was pressed: what is shown until the page is left. */
  const [frozen, setFrozen] = useState<AppData | null>(null);
  const issuing = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  useLoadHold(changed);

  // After the render that opened the part of the form the field is in.
  useEffect(() => {
    if (refusal?.target) document.getElementById(refusal.target)?.focus();
  }, [refusal]);

  const book = frozen ?? data;
  const stored = book.invoices.find((invoice) => invoice.id === id);
  if (!stored) return <Refused id={id} message="Tuhle fakturu mezitím smazala jiná záložka." />;

  const asksPaid = !stored.paid;
  const recordsPayment = asksPaid && paidNow;
  const paidProblem = recordsPayment ? markDateProblem(paidDate, today) : null;
  // The payment is not stored before the button; the preview and the checks see the invoice as it will be then.
  const previewData =
    recordsPayment && paidProblem === null
      ? applyAppAction(book, { type: 'invoice/setPaid', id, paidAt: paidDate }).data
      : book;
  const original = previewData.invoices.find((invoice) => invoice.id === id) ?? stored;
  const refund = asksPaid ? paidNow : true;
  const vatPayer = original.supplier.vatPayer;

  const base = creditRequest(original, previewData, today);
  const issueDate = typedIssue ?? base.issueDate;
  // A payer's untouched day of correction is today, but never after the issue nor before the original supply.
  const correctionDate = vatPayer
    ? (typedCorrection ?? later(original.taxableSupplyDate, earlier(today, issueDate)))
    : later(issueDate, original.taxableSupplyDate);
  const number =
    typedNumber ?? nextCreditNumber(previewData.invoices, isIsoDate(issueDate) ? issueDate : base.issueDate);
  const reason = typedReason ?? CREDIT_REASON[part ? 'part' : 'rest'];
  const remaining = remainingToCredit(original, previewData.invoices);
  const groups = remaining.groups.filter(({ enteredCents }) => enteredCents > 0);
  const request: CreditRequest = {
    originalId: id,
    number,
    issueDate,
    correctionDate,
    reason,
    amounts: part ? groups.map(({ treatment }) => ({ treatment, cents: entered[treatment] ?? 0 })) : 'rest',
  };
  const preview: Invoice = buildCreditNote(previewData, request);
  const totals = invoiceTotals(preview);
  const creditedCents = 0 - totals.totalCents;
  const readable = !part || groups.every(({ treatment }) => !unreadable.has(treatment));
  const credits = creditsOf(previewData.invoices, id);
  const sentence = creditSentence({
    part,
    refund,
    invoiceCents: invoiceTotals(original).totalCents,
    // Null until an earlier credit note took a part of the invoice.
    restCents: credits.length > 0 ? remaining.totalCents : null,
  });

  /** Any change of the form answers the last refusal. */
  const edit = <T,>(set: (value: T) => void) => {
    return (value: T) => {
      setRefusal(null);
      setChanged(true);
      set(value);
    };
  };
  const errorOf = (field: Refusal['field']) => (refusal?.field === field && refusal.target ? refusal.message : null);

  const changePart = edit((next: boolean) => {
    setPart(next);
    setUnreadable(new Set());
    // An offered reason speaks of the whole or of a part; only the user's own words fit both.
    if (typedReason !== null && [...REASONS.rest, ...REASONS.part].includes(typedReason)) setReason(null);
  });
  // The pressed choice pressed again changes nothing: the fields stay mounted with their text.
  const switchPart = (next: boolean) => {
    if (next !== part) changePart(next);
  };

  /** The first wrong thing of the form, or null when the credit note can be issued. */
  const findRefusal = (): Refusal | null => {
    const wrong = groups.find(({ treatment }) => unreadable.has(treatment));
    // The field says what is wrong with it itself.
    if (part && wrong) return { message: '', field: 'amount', target: amountId(wrong.treatment) };
    if (paidProblem !== null) return { message: paidProblem, field: 'paidDate', target: 'credit-paid-date' };
    const found = findCreditProblem(previewData, request);
    if (!found) return null;
    const { field, message } = found;
    if (field === 'original') return { message, field, target: null };
    if (field === 'correctionDate') return { message, field, target: vatPayer ? 'credit-correction' : null };
    if (field !== 'amount') return { message, field, target: TARGETS[field] };
    const over = groups.find(({ treatment, enteredCents }) => (entered[treatment] ?? 0) > enteredCents) ?? groups[0];
    return { message, field, target: part && over ? amountId(over.treatment) : null };
  };

  const issue = () => {
    if (issuing.current) return;
    const wrong = findRefusal();
    if (wrong) {
      setRefusal(wrong);
      return;
    }
    issuing.current = true;
    setRefusal(null);
    setFrozen(book);
    const refuse = (message: string) => {
      issuing.current = false;
      setFrozen(null);
      setRefusal({ message, field: 'original', target: null });
    };
    if (recordsPayment) {
      const paid = dispatch({ type: 'invoice/setPaid', id, paidAt: paidDate });
      if (paid.result === 'rejected') return refuse(paid.reason);
    }
    const done = dispatch({
      type: 'creditNote/issue',
      request,
      expectedTotalCents: totals.totalCents,
      now: new Date().toISOString(),
    });
    if (done.result === 'rejected') {
      return refuse(recordsPayment ? `Platbu jsem zapsal, ale dobropis se nevystavil. ${done.reason}` : done.reason);
    }
    const issued = latest().data.invoices.find((invoice) => invoice.number === preview.number);
    const tone = done.result === 'stored' ? 'happy' : 'watch';
    toast(withStoredNote(`Dobropis ${preview.number} je hotový.`, done), tone);
    navigate(issued ? { name: 'faktura', id: issued.id } : { name: 'faktury' });
  };

  // Enter in a field leads to the button and never issues: this is a tax document.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement) onEnter(event, () => button.current?.focus());
  };

  const invalidAmount = groups.find(({ treatment }) => refusal?.target === amountId(treatment))?.treatment ?? null;
  const gives =
    !readable || creditedCents <= 0
      ? ''
      : refund
        ? `Zákazník dostane zpět ${formatCzk(creditedCents)}${totals.vatCents === 0 ? '' : ' včetně DPH'}.`
        : `Zákazník zaplatí o ${formatCzk(creditedCents)} méně.`;

  return (
    <div className="desk">
      <div className="container case">
        <div className="case__side credit" onKeyDown={onKeyDown}>
          <Back id={id} />
          <h1>Dobropis k faktuře {original.number}</h1>
          <p className="credit__say">{sentence}</p>
          {stored.sentAt === null && asksPaid && credits.length === 0 ? (
            <p className="field__hint">Jestli fakturu zákazník ještě nemá, stačí ji upravit nebo smazat.</p>
          ) : null}

          {asksPaid ? (
            <div className="field">
              <p className="field__label" id="credit-paid-question">
                Zaplatil už zákazník tuhle fakturu?
              </p>
              <div className="segmented" role="group" aria-labelledby="credit-paid-question">
                <button type="button" aria-pressed={!paidNow} onClick={() => edit(setPaidNow)(false)}>
                  Ještě ne
                </button>
                <button type="button" aria-pressed={paidNow} onClick={() => edit(setPaidNow)(true)}>
                  Už zaplatil
                </button>
              </div>
            </div>
          ) : null}
          {recordsPayment ? (
            <Field label="Kdy peníze přišly" htmlFor="credit-paid-date" error={errorOf('paidDate')}>
              <input
                id="credit-paid-date"
                type="date"
                className="input"
                min="2000-01-01"
                max={today}
                value={paidDate}
                onChange={(event) => edit(setPaidDate)(event.target.value)}
              />
            </Field>
          ) : null}

          <div className="credit__reason">
            <Field label="Důvod" htmlFor="credit-reason" error={errorOf('reason')}>
              <input
                id="credit-reason"
                className="input"
                autoComplete="off"
                maxLength={LIMITS.text}
                value={reason}
                onChange={(event) => edit(setReason)(event.target.value)}
              />
            </Field>
            <div className="credit__chips" role="group" aria-label="Časté důvody">
              {REASONS[part ? 'part' : 'rest'].map((text) => (
                <button
                  key={text}
                  type="button"
                  className="btn btn--light btn--sm"
                  onClick={() => edit(setReason)(text)}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>

          <div className="form-problem" role="alert">
            {refusal && !refusal.target ? refusal.message : null}
          </div>
          <button
            ref={button}
            type="button"
            className="btn btn--lg btn--primary"
            onClick={issue}
            onKeyDown={(event) => {
              // A key held since the field before it must not press the button.
              if (event.key === 'Enter' && event.repeat) event.preventDefault();
            }}
          >
            {readable && creditedCents > 0
              ? `Vystavit dobropis na ${sentenceAmount(creditedCents)}`
              : 'Vystavit dobropis'}
          </button>

          <More
            title="Jen část, jiné číslo nebo datum"
            note={`${number}, ${formatCzechDate(issueDate)}`}
            openFor={
              refusal && ['amount', 'number', 'issueDate', 'correctionDate'].includes(refusal.field) ? refusal : null
            }
          >
            <div className="segmented" role="group" aria-label="Celá faktura, nebo jen část">
              <button type="button" aria-pressed={!part} onClick={() => switchPart(false)}>
                Celou fakturu
              </button>
              <button type="button" aria-pressed={part} onClick={() => switchPart(true)}>
                Jen část
              </button>
            </div>
            {part ? (
              <>
                <CreditAmounts
                  groups={groups}
                  entered={entered}
                  vatPayer={vatPayer}
                  withVat={hasPricesWithVat(original)}
                  refund={refund}
                  invalid={invalidAmount}
                  error={errorOf('amount') || null}
                  onAmount={(treatment, cents) => edit(setEntered)({ ...entered, [treatment]: cents })}
                  onReadable={(treatment, isReadable) =>
                    setUnreadable((before) => {
                      const next = new Set(before);
                      if (isReadable) next.delete(treatment);
                      else next.add(treatment);
                      return next;
                    })
                  }
                />
                <p className="credit__gives" role="status">
                  {gives}
                </p>
              </>
            ) : null}
            <Field label="Číslo dobropisu" htmlFor="credit-number" error={errorOf('number')}>
              <input
                id="credit-number"
                className="input"
                autoComplete="off"
                maxLength={LIMITS.text}
                value={number}
                onChange={(event) => edit(setNumber)(event.target.value)}
              />
            </Field>
            <Field label="Datum vystavení" htmlFor="credit-issue" error={errorOf('issueDate')}>
              <input
                id="credit-issue"
                type="date"
                className="input"
                value={issueDate}
                onChange={(event) => edit(setIssueDate)(event.target.value)}
              />
            </Field>
            {vatPayer ? (
              <Field
                label="Datum opravy"
                htmlFor="credit-correction"
                hint="Den, kdy ses se zákazníkem domluvil."
                error={errorOf('correctionDate')}
              >
                <input
                  id="credit-correction"
                  type="date"
                  className="input"
                  value={correctionDate}
                  onChange={(event) => edit(setCorrectionDate)(event.target.value)}
                />
              </Field>
            ) : null}
          </More>
        </div>
        <div className="case__paper">
          <InvoicePaper invoice={preview} logo={logoUrl(book.logos, preview.appearance.logoId)} />
        </div>
      </div>
      <Clouds className="desk__clouds" />
    </div>
  );
}
