import { useEffect, useRef, useState } from 'react';
import { formatCzechDate } from '../../domain/dates';
import type { InvoiceMark } from '../../domain/invoiceMark';
import { getStatus } from '../../domain/invoiceStatus';
import { invoiceTotals } from '../../domain/invoiceTotals';
import { logoUrl } from '../../domain/logos';
import { formatCzk } from '../../domain/money';
import { MARK_GONE } from '../../domain/records';
import { todayIso } from '../clock';
import { AdSlot } from '../components/AdSlot';
import { Eyes } from '../components/Eyes';
import { IconArrowLeft, IconCheck, IconCopy, IconDownload, IconPencil, IconTrash, IconUndo } from '../components/Icons';
import { InvoicePaper } from '../components/InvoicePaper';
import { MarkDate } from '../components/MarkDate';
import { NotFound } from '../components/NotFound';
import { ReminderCard } from '../components/ReminderCard';
import { StatusChip } from '../components/StatusChip';
import { useToast } from '../components/Toast';
import { Toggle } from '../components/Toggle';
import { useLoadHold } from '../LinkedFileProvider';
import { paymentReminder } from '../paymentReminder';
import { navigate, toHash } from '../router';
import { useStore } from '../StoreProvider';
import { dueLabel, withStoredNote } from '../texts';
import { printInvoice } from '../printInvoice';
import { useDocumentTitle } from '../useDocumentTitle';
import { useDuplicateInvoice } from '../useDuplicateInvoice';

// The longest amount that fits the summary card of a narrow phone at the full size, "9 999 999,00 Kč".
const FULL_SIZE_TOTAL_CHARS = 15;
// Number and customer name together; longer ones wrap to so many lines that the side outgrows a laptop screen.
const STICKY_SIDE_NAME_CHARS = 120;

export function InvoiceDetail({ id }: { id: string }) {
  const { data, dispatch } = useStore();
  const toast = useToast();
  const duplicateOf = useDuplicateInvoice();
  // Once used, the switch stays for this visit: switching it off must not remove the focused control.
  const [remindedUsed, setRemindedUsed] = useState(false);
  const invoice = data.invoices.find((item) => item.id === id);
  const [editing, setEditing] = useState<InvoiceMark | null>(null);
  // The open date form was filled from the current data, so newer data from the linked file waits for it. A form
  // whose invoice is gone is not shown any more, and must not keep the data waiting.
  useLoadHold(invoice !== undefined && editing !== null);
  const [lostForms, setLostForms] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useDocumentTitle(invoice ? `Faktura ${invoice.number}` : 'Faktura nenalezena');

  // Another tab removed the mark under the open form (the own toggles close it first). Adjusted while rendering, so
  // the form cannot come back when the mark is set again.
  const marked = { sent: invoice?.sentAt !== null, reminded: invoice?.remindedAt !== null, paid: invoice?.paid };
  if (invoice && editing !== null && !marked[editing]) {
    setEditing(null);
    setLostForms(lostForms + 1);
  }
  useEffect(() => {
    if (lostForms === 0) return;
    toast(MARK_GONE);
    // Only when the focus fell with the form, not from wherever else the user has it.
    if (document.activeElement === document.body) heading.current?.focus();
  }, [lostForms, toast]);

  if (!invoice) return <NotFound />;

  const today = todayIso();
  const status = getStatus(invoice, today);
  const total = invoiceTotals(invoice).totalCents;
  const reminder = paymentReminder(invoice, today);
  const totalText = formatCzk(total);
  const tallSide = invoice.number.length + invoice.customer.name.length > STICKY_SIDE_NAME_CHARS;

  // The marks take the day of the click, not of the last render: the page may have been open since yesterday.
  const togglePaid = () => {
    setEditing((open) => (open === 'paid' ? null : open));
    if (invoice.paid) {
      const done = dispatch({ type: 'invoice/setPaid', id: invoice.id, paidAt: null });
      toast(withStoredNote(`Faktura ${invoice.number} je zpátky mezi nezaplacenými.`, done));
    } else {
      const done = dispatch({ type: 'invoice/setPaid', id: invoice.id, paidAt: todayIso() });
      const tone = done.result === 'stored' ? 'happy' : 'watch';
      toast(withStoredNote(`Faktura ${invoice.number} je zaplacená. Dobrá práce.`, done), tone);
    }
  };

  const markSent = (sent: boolean) => {
    setEditing((open) => (open === 'sent' ? null : open));
    const done = dispatch({ type: 'invoice/setSent', id: invoice.id, sentAt: sent ? todayIso() : null });
    const message = sent ? 'je označená jako odeslaná.' : 'už není označená jako odeslaná.';
    toast(withStoredNote(`Faktura ${invoice.number} ${message}`, done));
  };

  const markReminded = (reminded: boolean) => {
    setEditing((open) => (open === 'reminded' ? null : open));
    setRemindedUsed(true);
    const done = dispatch({ type: 'invoice/setReminded', id: invoice.id, remindedAt: reminded ? todayIso() : null });
    const message = reminded ? 'je označená jako připomenutá.' : 'už není označená jako připomenutá.';
    toast(withStoredNote(`Faktura ${invoice.number} ${message}`, done));
  };

  const correctDate = (mark: InvoiceMark) => (date: string) => {
    const done = dispatch({ type: 'invoice/correctMarkDate', id: invoice.id, mark, date, today: todayIso() });
    const what = { sent: 'odeslání', reminded: 'připomenutí', paid: 'úhrady' }[mark];
    toast(withStoredNote(`Datum ${what} faktury ${invoice.number} je změněné.`, done));
    // The mark and its button may be gone with the refusal.
    if (done.result === 'rejected') heading.current?.focus();
  };

  const formProps = (mark: InvoiceMark) => ({
    mark,
    open: editing === mark,
    onOpen: () => setEditing(mark),
    onClose: () => setEditing(null),
    onSave: correctDate(mark),
  });

  const remove = () => {
    if (!window.confirm(`Smazat fakturu ${invoice.number}? Nejde to vrátit.`)) return;
    const done = dispatch({ type: 'invoice/delete', id: invoice.id });
    toast(withStoredNote(`Faktura ${invoice.number} je smazaná.`, done));
    navigate({ name: 'faktury' });
  };

  return (
    <div className="page container">
      <a className="back" href={toHash({ name: 'faktury' })}>
        <IconArrowLeft size={18} />
        Všechny faktury
      </a>

      <div className="detail">
        <div className="detail__paper">
          <InvoicePaper invoice={invoice} logo={logoUrl(data.logos, invoice.appearance.logoId)} />
        </div>

        <aside className={tallSide ? 'detail__side detail__side--tall' : 'detail__side'}>
          <section className="card detail__summary">
            <StatusChip status={status} />
            <h1 ref={heading} tabIndex={-1}>
              Faktura {invoice.number}
            </h1>
            <p className="detail__customer">{invoice.customer.name}</p>
            <strong
              className={
                totalText.length > FULL_SIZE_TOTAL_CHARS ? 'detail__total detail__total--long' : 'detail__total'
              }
            >
              {totalText}
            </strong>
            <p className="detail__due">
              <Eyes size={18} mood={invoice.paid ? 'happy' : 'watch'} variant="outline" />
              {dueLabel(invoice, today)}
            </p>

            <button
              type="button"
              className={`btn ${invoice.paid ? 'btn--outline' : 'btn--primary'}`}
              onClick={togglePaid}
            >
              {invoice.paid ? <IconUndo size={18} /> : <IconCheck size={18} />}
              {invoice.paid ? 'Vrátit mezi nezaplacené' : 'Označit jako zaplacenou'}
            </button>
            {invoice.paid && <MarkDate {...formProps('paid')} date={invoice.paidAt} />}
            <Toggle
              label="Odesláno"
              checked={invoice.sentAt !== null}
              onChange={markSent}
              hint={invoice.sentAt !== null ? formatCzechDate(invoice.sentAt) : 'Zapni, až fakturu pošleš.'}
            />
            {invoice.sentAt !== null && <MarkDate {...formProps('sent')} date={invoice.sentAt} />}
            {status === 'overdue' || invoice.remindedAt !== null || remindedUsed ? (
              <Toggle
                label="Připomenuto"
                checked={invoice.remindedAt !== null}
                onChange={markReminded}
                hint={
                  invoice.remindedAt !== null ? formatCzechDate(invoice.remindedAt) : 'Zapni, až připomínku pošleš.'
                }
              />
            ) : null}
            {invoice.remindedAt !== null && <MarkDate {...formProps('reminded')} date={invoice.remindedAt} />}
            <div className="detail__actions">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => printInvoice(invoice.number)}
                title="Otevře tisk, kde zvolíš Uložit jako PDF."
              >
                <IconDownload size={18} />
                Stáhnout PDF
              </button>
              <a className="btn btn--outline" href={toHash({ name: 'upravit', id: invoice.id })}>
                <IconPencil size={18} />
                Upravit
              </a>
              <button type="button" className="btn btn--outline" onClick={() => duplicateOf(invoice)}>
                <IconCopy size={18} />
                Duplikovat
              </button>
              <button type="button" className="btn btn--outline btn--danger" onClick={remove}>
                <IconTrash size={18} />
                Smazat fakturu
              </button>
            </div>
            <p className="field__hint">Stáhnout PDF otevře tisk, kde zvolíš Uložit jako PDF.</p>
          </section>

          {reminder ? (
            <ReminderCard
              reminder={reminder}
              incomplete={invoice.supplier.bankAccount.trim() === '' || invoice.variableSymbol === ''}
            />
          ) : null}

          <AdSlot />
        </aside>
      </div>
    </div>
  );
}
