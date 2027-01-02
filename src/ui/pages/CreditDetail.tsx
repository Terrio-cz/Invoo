import { useCallback, useRef, useState } from 'react';
import { creditBalances } from '../../domain/creditBalance';
import { formatCzechDate } from '../../domain/dates';
import type { Invoice } from '../../domain/invoice';
import type { InvoiceMark } from '../../domain/invoiceMark';
import { getStatus } from '../../domain/invoiceStatus';
import { invoiceTotals } from '../../domain/invoiceTotals';
import { logoUrl } from '../../domain/logos';
import { todayIso } from '../clock';
import { Clouds } from '../components/Clouds';
import { IconArrowLeft, IconCheck, IconDownload, IconTrash, IconUndo } from '../components/Icons';
import { InvoicePaper } from '../components/InvoicePaper';
import { MarkDate } from '../components/MarkDate';
import { NotFound } from '../components/NotFound';
import { Plane } from '../components/Plane';
import { useToast } from '../components/Toast';
import { Toggle } from '../components/Toggle';
import { printInvoice } from '../printInvoice';
import { navigate, toHash } from '../router';
import { sentenceAmount } from '../sentenceAmount';
import { useStore } from '../StoreProvider';
import { stateLabel, paymentMessage, withStoredNote } from '../texts';
import { useDocumentTitle } from '../useDocumentTitle';
import { useMarkForms } from '../useMarkForms';
import { useTone } from '../useTone';

const REFUND_DATE = { label: 'Datum vrácení', change: 'Změnit datum vrácení', add: 'Doplnit datum vrácení' };

/** The page of one credit note: what to do with it now, one step at a time. */
export function CreditDetail({ id }: { id: string }) {
  const { data, dispatch } = useStore();
  const toast = useToast();
  const [removed, setRemoved] = useState<Invoice>();
  const credit = data.invoices.find((item) => item.id === id) ?? removed;
  const { heading, afterChange, formState, closeForm } = useMarkForms(credit);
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
  useTone(credit ? getStatus(credit, todayIso(), balance) : 'calm');
  useDocumentTitle(credit ? `Dobropis ${credit.number}` : 'Dobropis nenalezen');

  const origin = credit?.creditOf;
  if (!credit || !origin) return <NotFound />;

  const original = data.invoices.find((item) => item.id === origin.id);
  const today = todayIso();
  const status = getStatus(credit, today, balance);
  const amount = <span className="case__amount">{sentenceAmount(0 - invoiceTotals(credit).totalCents)}</span>;
  const next = credit.sentAt === null ? 'send' : origin.refund && !credit.paid ? 'refund' : 'none';

  // The marks take the day of the click, not of the last render: the page may have been open since yesterday.
  const markSent = (sent: boolean) => {
    const done = afterChange(() => {
      closeForm('sent');
      return dispatch({ type: 'invoice/setSent', id, sentAt: sent ? todayIso() : null });
    });
    const message = sent ? 'je označený jako odeslaný.' : 'už není označený jako odeslaný.';
    toast(withStoredNote(`Dobropis ${credit.number} ${message}`, done));
  };

  const markReturned = (returned: boolean) => {
    const done = afterChange(() => {
      closeForm('paid');
      return dispatch({ type: 'invoice/setPaid', id, paidAt: returned ? todayIso() : null });
    });
    toast(
      withStoredNote(paymentMessage(credit, returned), done),
      returned && done.result === 'stored' ? 'happy' : 'watch',
    );
  };

  const correctDate = (mark: InvoiceMark) => (date: string) => {
    const done = afterChange(() => dispatch({ type: 'invoice/correctMarkDate', id, mark, date, today: todayIso() }));
    const what = mark === 'sent' ? 'odeslání' : 'vrácení';
    toast(withStoredNote(`Datum ${what} dobropisu ${credit.number} je změněné.`, done));
    // The mark and its button may be gone with the refusal.
    if (done.result === 'rejected') heading.current?.focus();
  };

  const formProps = (mark: InvoiceMark) => ({ ...formState(mark), onSave: correctDate(mark) });

  const remove = () => {
    if (!window.confirm(`Smazat dobropis ${credit.number}? Jestli ho už zákazník má, nemaž ho.`)) return;
    // The page is left after the data changed: until then it keeps showing what it removed.
    setRemoved(credit);
    const done = dispatch({ type: 'invoice/delete', id });
    toast(withStoredNote(`Dobropis ${credit.number} je smazaný.`, done));
    navigate(original ? { name: 'faktura', id: original.id } : { name: 'faktury' });
  };

  const pdf = (
    <button
      key="pdf"
      ref={pdfButton}
      type="button"
      className={`btn ${next === 'send' ? 'btn--lg btn--primary' : 'btn--light'}`}
      title="V okně tisku vyber místo tiskárny Uložit jako PDF."
      onClick={() => printInvoice(credit.number, 'Dobropis')}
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
            <h1 ref={heading} tabIndex={-1}>
              {next === 'send' ? (
                'Hotovo, teď ho pošli'
              ) : next === 'refund' ? (
                <>Teď vrať {amount}</>
              ) : (
                'Hotovo, tady už nic dělat nemusíš.'
              )}
            </h1>
            <p>
              <strong>{credit.customer.name}</strong>
              <span>
                Dobropis {credit.number} k faktuře{' '}
                {original ? <a href={toHash({ name: 'faktura', id: original.id })}>{origin.number}</a> : origin.number}
                {next === 'refund' ? null : <>, {amount}</>}
              </span>
            </p>
            <p className={`chip chip--${status} case__chip`}>
              {next === 'send' ? 'čeká na odeslání' : stateLabel(credit, status, today)}
            </p>
          </header>

          <div className="case__main">
            <div className="case__buttons">
              {next === 'send' ? pdf : null}
              {next === 'send' ? (
                <button key="sent" type="button" className="btn btn--lg btn--light" onClick={() => markSent(true)}>
                  <Plane size={30} />
                  Odesláno
                </button>
              ) : null}
              {next === 'refund' ? (
                <button
                  key="returned"
                  type="button"
                  className="btn btn--lg btn--primary"
                  onClick={() => markReturned(true)}
                >
                  <IconCheck size={20} />
                  Peníze vráceny
                </button>
              ) : null}
            </div>
          </div>

          <div className="case__more">
            {next === 'send' ? null : pdf}
            <button type="button" className="btn btn--light btn--danger" onClick={remove}>
              <IconTrash size={18} />
              Smazat
            </button>
            {/* Money may go back before the note is sent, as an unsent invoice may be paid. */}
            {next === 'send' && origin.refund && !credit.paid ? (
              <button key="returned-early" type="button" className="btn btn--light" onClick={() => markReturned(true)}>
                <IconCheck size={18} />
                Peníze vráceny
              </button>
            ) : null}
            {origin.refund && credit.paid ? (
              <button
                key="unreturn"
                type="button"
                className="btn btn--light case__unpay"
                onClick={() => markReturned(false)}
              >
                <IconUndo size={18} />
                Peníze ještě nejsou vrácené
              </button>
            ) : null}
          </div>
          <p className="case__tip">PDF: v okně tisku vyber místo tiskárny „Uložit jako PDF“.</p>

          <ol className="trail" aria-label="Co se s dobropisem stalo">
            <li className="is-done">
              <span className="trail__eye" aria-hidden="true" />
              <p className="trail__what">
                <span>Vystaveno</span>
                <span>{credit.issueDate ? formatCzechDate(credit.issueDate) : 'bez data'}</span>
              </p>
            </li>
            <li className={credit.sentAt !== null ? 'is-done' : undefined}>
              <span className="trail__eye" aria-hidden="true" />
              <div className="trail__what">
                <Toggle
                  label="Odesláno"
                  checked={credit.sentAt !== null}
                  onChange={markSent}
                  hint={
                    credit.sentAt !== null
                      ? formatCzechDate(credit.sentAt)
                      : credit.supplier.vatPayer
                        ? 'DPH se počítá do měsíce, kdy dobropis odešel.'
                        : 'Zapni, až dobropis pošleš.'
                  }
                />
              </div>
              <div className="trail__more">
                {credit.sentAt !== null && <MarkDate {...formProps('sent')} date={credit.sentAt} />}
              </div>
            </li>
            {origin.refund ? (
              <li className={credit.paid ? 'is-done' : undefined}>
                <span className="trail__eye" aria-hidden="true" />
                <p className="trail__what">
                  <span>Peníze vráceny</span>
                  <span>
                    {credit.paid ? (credit.paidAt ? formatCzechDate(credit.paidAt) : 'bez data') : 'zatím ne'}
                  </span>
                </p>
                <div className="trail__more">
                  {credit.paid && <MarkDate {...formProps('paid')} date={credit.paidAt} texts={REFUND_DATE} />}
                </div>
              </li>
            ) : null}
          </ol>
        </aside>
        <div className="case__paper">
          <InvoicePaper invoice={credit} logo={logoUrl(data.logos, credit.appearance.logoId)} />
        </div>
      </div>
      <Clouds className="desk__clouds" />
    </div>
  );
}
