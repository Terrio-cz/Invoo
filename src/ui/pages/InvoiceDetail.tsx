import { useCallback, useId, useRef, useState } from 'react';
import { creditBalances, creditsOf } from '../../domain/creditBalance';
import { editLock } from '../../domain/creditLock';
import { formatCzechDate } from '../../domain/dates';
import type { Invoice } from '../../domain/invoice';
import type { InvoiceMark } from '../../domain/invoiceMark';
import { getStatus } from '../../domain/invoiceStatus';
import { invoiceTotals } from '../../domain/invoiceTotals';
import { logoUrl } from '../../domain/logos';
import { formatCzk } from '../../domain/money';
import { canDraw3d } from '../canDraw3d';
import { todayIso } from '../clock';
import { AdSlot } from '../components/AdSlot';
import { Clouds } from '../components/Clouds';
import { Eyes } from '../components/Eyes';
import { FlightOverlay, type Flight } from '../components/FlightOverlay';
import { FlightPath } from '../components/FlightPath';
import { IconArrowLeft, IconCheck, IconCopy, IconDownload, IconPencil, IconTrash, IconUndo } from '../components/Icons';
import { InvoicePaper } from '../components/InvoicePaper';
import { IsdocDownload } from '../components/IsdocDownload';
import { MarkDate } from '../components/MarkDate';
import { NotFound } from '../components/NotFound';
import { Plane } from '../components/Plane';
import { ReminderCard } from '../components/ReminderCard';
import { useToast } from '../components/Toast';
import { Toggle } from '../components/Toggle';
import { mailtoLink } from '../mailtoLink';
import { paymentReminder } from '../paymentReminder';
import { printInvoice } from '../printInvoice';
import { navigate, toHash } from '../router';
import { sentenceAmount } from '../sentenceAmount';
import { useStore } from '../StoreProvider';
import { stateLabel, paymentMessage, withStoredNote } from '../texts';
import { useCalmMotion } from '../useCalmMotion';
import { useDocumentTitle } from '../useDocumentTitle';
import { useDuplicateInvoice } from '../useDuplicateInvoice';
import { useFlightAhead } from '../useFlightAhead';
import { useMarkForms } from '../useMarkForms';
import { useTone } from '../useTone';

// The longest amount that fits the sentence of a narrow phone at the full size, "9 999 999,00 Kč".
const FULL_SIZE_TOTAL_CHARS = 15;

/** What to do now, under the sentence that says how the invoice stands. */
const NEXT = {
  send: 'Stáhni PDF, pošli ho zákazníkovi a pak tu klikni na Odesláno.',
  paid: 'Až peníze přijdou na účet, klikni na Zaplaceno.',
  remind: 'Otevře se tvůj e-mail s hotovým textem. Doplníš jen adresu. Invoo nic neposílá.',
  copy: 'Text připomínky najdeš níž. Zkopíruj ho a pošli zákazníkovi.',
  none: 'Hotovo, tady už nic dělat nemusíš.',
  cancelled: 'Není co platit.',
};

export function InvoiceDetail({ id }: { id: string }) {
  const { data, dispatch } = useStore();
  const toast = useToast();
  const duplicateOf = useDuplicateInvoice();
  // Once used, the switch stays for this visit: switching it off must not remove the focused control.
  const [remindedUsed, setRemindedUsed] = useState(false);
  const [removed, setRemoved] = useState<Invoice>();
  const invoice = data.invoices.find((item) => item.id === id) ?? removed;
  const { heading, afterChange, formState, closeForm } = useMarkForms(invoice);
  const paper = useRef<HTMLDivElement>(null);
  const calm = useCalmMotion();
  // The last flight stays after it has landed: how the paper comes back depends on its kind.
  const [flight, setFlight] = useState<(Flight & { serial: number }) | null>(null);
  const [inAir, setInAir] = useState(false);
  const landed = useCallback(() => setInAir(false), []);
  useFlightAhead(!calm && invoice !== undefined && !invoice.paid);
  const warningId = useId();
  // The PDF button moves when the state changes, also by another tab. The focus the user put on it goes with it.
  const pdfHadFocus = useRef(false);
  const pdfButton = useCallback((button: HTMLButtonElement) => {
    if (pdfHadFocus.current) button.focus({ preventScroll: true });
    pdfHadFocus.current = false;
    return () => {
      pdfHadFocus.current = document.activeElement === button;
    };
  }, []);
  const balance = creditBalances(data.invoices).get(id);
  const tone = invoice ? getStatus(invoice, todayIso(), balance) : 'calm';
  // A cancelled invoice asks for nothing, so its sky is the quiet one.
  useTone(tone === 'credited' ? 'calm' : tone);
  useDocumentTitle(invoice ? `Faktura ${invoice.number}` : 'Faktura nenalezena');

  if (!invoice) return <NotFound />;

  const today = todayIso();
  const status = getStatus(invoice, today, balance);
  const reminder = paymentReminder(invoice, today, creditsOf(data.invoices, invoice.id));
  const mail = reminder ? mailtoLink(reminder) : null;
  const credits = creditsOf(data.invoices, invoice.id);
  const lock = editLock(data.invoices, invoice);
  const totalCents = invoiceTotals(invoice).totalCents;
  // Credit notes that lower the payment count before and after it; a refund goes back apart.
  const owedCents = balance?.owedCents ?? totalCents;
  const lowering = credits.filter(({ creditOf }) => !creditOf?.refund);
  const cancelled = status === 'credited';
  const creditable = totalCents > 0 && totalCents - (balance?.creditedCents ?? 0) > 0;
  const next = cancelled
    ? 'cancelled'
    : invoice.paid
      ? 'none'
      : reminder
        ? mail === null
          ? 'copy'
          : 'remind'
        : invoice.sentAt === null
          ? 'send'
          : 'paid';
  const incomplete = invoice.supplier.bankAccount.trim() === '' || invoice.variableSymbol === '';

  const total = formatCzk(owedCents);
  const long = total.length > FULL_SIZE_TOTAL_CHARS;
  // A sentence reads better without ",00"; a very long amount is shown exactly as on the paper, only smaller.
  const amount = <span className="case__amount">{long ? total : sentenceAmount(owedCents)}</span>;
  const amountInSentence = !invoice.paid && !cancelled && (status === 'overdue' || next !== 'send');
  const say = cancelled ? (
    'Zrušeno dobropisem'
  ) : invoice.paid ? (
    'Zaplaceno'
  ) : status === 'overdue' ? (
    <>{amount} už mělo přijít</>
  ) : next === 'send' ? (
    'Hotovo, teď ji pošli'
  ) : (
    <>Na cestě je {amount}</>
  );

  /** The invoice folds and leaves, or comes back with its stamp. Decoration: the change is already made. */
  const fly = (kind: Flight['kind'], stamp?: string) => {
    const from = paper.current?.querySelector('.paper')?.getBoundingClientRect();
    if (!from || calm || !canDraw3d()) return;
    const { left, top, width, height } = from;
    setInAir(true);
    setFlight((last) => ({
      serial: (last?.serial ?? 0) + 1,
      kind,
      invoice,
      logo: logoUrl(data.logos, invoice.appearance.logoId),
      from: { left, top, width, height },
      ...(stamp ? { stamp } : {}),
    }));
  };

  // The marks take the day of the click, not of the last render: the page may have been open since yesterday.
  const togglePaid = () => {
    const paidAt = invoice.paid ? null : todayIso();
    const done = afterChange(() => {
      closeForm('paid');
      // An undone mark takes its flight with it.
      setInAir(false);
      return dispatch({ type: 'invoice/setPaid', id: invoice.id, paidAt });
    });
    if (paidAt === null) {
      toast(withStoredNote(paymentMessage(invoice, false), done));
      return;
    }
    if (done.result !== 'rejected') fly('land', `Zaplaceno ${formatCzechDate(paidAt)}`);
    const tone = done.result === 'stored' ? 'happy' : 'watch';
    toast(withStoredNote(paymentMessage(invoice, true), done), tone);
  };

  const markSent = (sent: boolean) => {
    const done = afterChange(() => {
      closeForm('sent');
      setInAir(false);
      return dispatch({ type: 'invoice/setSent', id: invoice.id, sentAt: sent ? todayIso() : null });
    });
    if (sent && done.result !== 'rejected') fly('send');
    const message = sent ? 'je označená jako odeslaná.' : 'už není označená jako odeslaná.';
    toast(withStoredNote(`Faktura ${invoice.number} ${message}`, done));
  };

  const markReminded = (reminded: boolean) => {
    closeForm('reminded');
    setRemindedUsed(true);
    const done = dispatch({ type: 'invoice/setReminded', id: invoice.id, remindedAt: reminded ? todayIso() : null });
    const message = reminded ? 'je označená jako připomenutá.' : 'už není označená jako připomenutá.';
    toast(withStoredNote(`Faktura ${invoice.number} ${message}`, done));
  };

  const correctDate = (mark: InvoiceMark) => (date: string) => {
    const done = afterChange(() =>
      dispatch({ type: 'invoice/correctMarkDate', id: invoice.id, mark, date, today: todayIso() }),
    );
    const what = { sent: 'odeslání', reminded: 'připomenutí', paid: 'úhrady' }[mark];
    toast(withStoredNote(`Datum ${what} faktury ${invoice.number} je změněné.`, done));
    // The mark and its button may be gone with the refusal.
    if (done.result === 'rejected') heading.current?.focus();
  };

  const formProps = (mark: InvoiceMark) => ({ ...formState(mark), onSave: correctDate(mark) });

  const remove = () => {
    if (!window.confirm(`Smazat fakturu ${invoice.number}? Nejde to vrátit.`)) return;
    // The page is left after the data changed: until then it keeps showing what it removed.
    setRemoved(invoice);
    const done = dispatch({ type: 'invoice/delete', id: invoice.id });
    toast(withStoredNote(`Faktura ${invoice.number} je smazaná.`, done));
    navigate({ name: 'faktury' });
  };

  const pdf = (
    <button
      key="pdf"
      ref={pdfButton}
      type="button"
      className={`btn ${next === 'send' ? 'btn--lg btn--primary' : 'btn--light'}`}
      title="V okně tisku vyber místo tiskárny Uložit jako PDF."
      onClick={() => printInvoice(invoice.number)}
    >
      <IconDownload size={20} />
      Stáhnout PDF
    </button>
  );

  return (
    <div className="desk">
      <div className="container case">
        <aside className="case__side">
          <a className="back" href={toHash({ name: 'faktury' })}>
            <IconArrowLeft size={20} />
            Všechny faktury
          </a>
          <header className="case__say">
            <h1 ref={heading} tabIndex={-1} className={long && amountInSentence ? 'case__sentence--long' : undefined}>
              {say}
            </h1>
            <p>
              <strong>{invoice.customer.name}</strong>
              <span>
                Faktura {invoice.number}
                {amountInSentence || cancelled ? null : <>, {amount}</>}
              </span>
              {!cancelled && owedCents !== totalCents ? (
                <span>
                  z {sentenceAmount(totalCents)} po {lowering.length === 1 ? 'dobropisu' : 'dobropisech'}
                </span>
              ) : null}
            </p>
            {cancelled ? (
              <p className={`chip chip--${status} case__chip`}>{stateLabel(invoice, status, today)}</p>
            ) : null}
          </header>
          {cancelled ? null : (
            <div className="case__path">
              <FlightPath invoice={invoice} status={status} today={today} />
              <p className={`chip chip--${status}`}>
                {invoice.paid ? <Eyes size={18} mood="happy" /> : null}
                {next === 'send' ? 'čeká na odeslání' : stateLabel(invoice, status, today)}
              </p>
            </div>
          )}

          <div className="case__main">
            <p className="case__next">{NEXT[next]}</p>
            {next === 'remind' && incomplete ? (
              <p className="case__warn" id={warningId}>
                Na faktuře chybí účet nebo variabilní symbol, proto není ani v textu e-mailu.
              </p>
            ) : null}
            <div className="case__buttons">
              {next === 'send' ? pdf : null}
              {next === 'send' ? (
                <button key="sent" type="button" className="btn btn--lg btn--light" onClick={() => markSent(true)}>
                  <Plane size={30} />
                  Odesláno
                </button>
              ) : null}
              {next === 'remind' ? (
                <a
                  key="remind"
                  className="btn btn--lg btn--primary"
                  href={mail ?? undefined}
                  aria-describedby={incomplete ? warningId : undefined}
                >
                  Napsat připomínku
                </a>
              ) : null}
              {next === 'send' || invoice.paid || cancelled ? null : (
                <button
                  key="paid"
                  type="button"
                  className={`btn btn--lg ${next === 'remind' ? 'btn--light' : 'btn--primary'}`}
                  onClick={togglePaid}
                >
                  <IconCheck size={20} />
                  Zaplaceno
                </button>
              )}
            </div>
          </div>

          <div className="case__more">
            {next === 'send' ? null : pdf}
            {lock === null ? (
              <a className="btn btn--light" href={toHash({ name: 'upravit', id: invoice.id })}>
                <IconPencil size={18} />
                Upravit
              </a>
            ) : null}
            <button type="button" className="btn btn--light" onClick={() => duplicateOf(invoice)}>
              <IconCopy size={18} />
              Kopírovat
            </button>
            {/* Keys of their own: React must not turn one of these into the other under the focus. */}
            {next === 'send' ? (
              <button key="paid-early" type="button" className="btn btn--light" onClick={togglePaid}>
                <IconCheck size={18} />
                Zaplaceno
              </button>
            ) : null}
            {lock === null ? (
              <button type="button" className="btn btn--light btn--danger" onClick={remove}>
                <IconTrash size={18} />
                Smazat
              </button>
            ) : null}
            {/* Money going back keeps the invoice paid. */}
            {invoice.paid && !balance?.refundCents ? (
              <button key="unpay" type="button" className="btn btn--light case__unpay" onClick={togglePaid}>
                <IconUndo size={18} />
                Vrátit mezi nezaplacené
              </button>
            ) : null}
          </div>
          {creditable ? (
            <div className="case__credit">
              <a className="btn btn--light" href={toHash({ name: 'dobropis', id: invoice.id })}>
                Vystavit dobropis
              </a>
            </div>
          ) : null}
          {lock !== null ? <p className="case__tip">{lock}</p> : null}
          <p className="case__tip">PDF: v okně tisku vyber místo tiskárny „Uložit jako PDF“.</p>
          <IsdocDownload invoice={invoice} />

          <ol className="trail" aria-label="Co se s fakturou stalo">
            <li className="is-done">
              <span className="trail__eye" aria-hidden="true" />
              <p className="trail__what">
                <span>Vystaveno</span>
                <span>{invoice.issueDate ? formatCzechDate(invoice.issueDate) : 'bez data'}</span>
              </p>
            </li>
            <li className={invoice.sentAt !== null ? 'is-done' : undefined}>
              <span className="trail__eye" aria-hidden="true" />
              <div className="trail__what">
                <Toggle
                  label="Odesláno"
                  checked={invoice.sentAt !== null}
                  onChange={markSent}
                  hint={invoice.sentAt !== null ? formatCzechDate(invoice.sentAt) : 'Zapni, až fakturu pošleš.'}
                />
              </div>
              <div className="trail__more">
                {invoice.sentAt !== null && <MarkDate {...formProps('sent')} date={invoice.sentAt} />}
              </div>
            </li>
            <li className={invoice.dueDate && invoice.dueDate <= today ? 'is-done' : undefined}>
              <span className="trail__eye" aria-hidden="true" />
              <p className="trail__what">
                <span>Splatnost</span>
                <span>{invoice.dueDate ? formatCzechDate(invoice.dueDate) : 'bez data'}</span>
              </p>
            </li>
            {status === 'overdue' || invoice.remindedAt !== null || remindedUsed ? (
              <li className={invoice.remindedAt !== null ? 'is-done' : undefined}>
                <span className="trail__eye" aria-hidden="true" />
                <div className="trail__what">
                  <Toggle
                    label="Připomenuto"
                    checked={invoice.remindedAt !== null}
                    onChange={markReminded}
                    hint={
                      invoice.remindedAt !== null ? formatCzechDate(invoice.remindedAt) : 'Zapni, až připomínku pošleš.'
                    }
                  />
                </div>
                <div className="trail__more">
                  {invoice.remindedAt !== null && <MarkDate {...formProps('reminded')} date={invoice.remindedAt} />}
                </div>
              </li>
            ) : null}
            <li className={invoice.paid ? 'is-done' : undefined}>
              <span className="trail__eye" aria-hidden="true" />
              <p className="trail__what">
                <span>Zaplaceno</span>
                <span>
                  {invoice.paid
                    ? invoice.paidAt
                      ? formatCzechDate(invoice.paidAt)
                      : 'bez data'
                    : cancelled
                      ? 'není co platit'
                      : 'zatím ne'}
                </span>
              </p>
              <div className="trail__more">
                {invoice.paid && <MarkDate {...formProps('paid')} date={invoice.paidAt} />}
              </div>
            </li>
            {credits.map((credit) => (
              <li key={credit.id} className="is-done">
                <span className="trail__eye" aria-hidden="true" />
                <p className="trail__what">
                  <span>
                    Dobropis <a href={toHash({ name: 'faktura', id: credit.id })}>{credit.number}</a>
                  </span>
                  <span>
                    {formatCzechDate(credit.issueDate)}, {formatCzk(invoiceTotals(credit).totalCents)}
                  </span>
                </p>
              </li>
            ))}
          </ol>

          {reminder ? <ReminderCard reminder={reminder} incomplete={incomplete} /> : null}
          <AdSlot />
        </aside>
        <div
          ref={paper}
          className={`case__paper${flight ? ` case__paper--${flight.kind}` : ''}${inAir ? ' is-flying' : ''}`}
        >
          <InvoicePaper invoice={invoice} logo={logoUrl(data.logos, invoice.appearance.logoId)} />
        </div>
      </div>
      <Clouds className="desk__clouds" />
      {flight && inAir ? <FlightOverlay key={flight.serial} flight={flight} onDone={landed} /> : null}
    </div>
  );
}
