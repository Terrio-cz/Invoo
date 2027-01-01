import { creditBalances, creditsOf } from './creditBalance';
import { isCreditNote, type Invoice } from './invoice';

// A credit note repeats the number, dates and amounts of its invoice, so neither may change under the other. Every
// function gives the Czech reason a change is refused, which also says what to do first, else null.

function deleteFirst(credits: readonly Invoice[]): string {
  const numbers = credits.map(({ number }) => number).join(', ');
  return `Nejdřív smaž ${credits.length === 1 ? 'dobropis' : 'dobropisy'} ${numbers}`;
}

export function editLock(invoices: readonly Invoice[], invoice: Invoice): string | null {
  const stored = invoices.find(({ id }) => id === invoice.id);
  if (isCreditNote(invoice) || (stored && isCreditNote(stored))) {
    return 'Vystavený dobropis nejde upravit. Smaž ho a vystav nový.';
  }
  const credits = creditsOf(invoices, invoice.id);
  return credits.length > 0 ? `Faktura má dobropis, proto ji nejde upravit. ${deleteFirst(credits)}.` : null;
}

export function deleteLock(invoices: readonly Invoice[], id: string): string | null {
  const credits = creditsOf(invoices, id);
  return credits.length > 0 ? `Faktura má dobropis, proto ji nejde smazat. ${deleteFirst(credits)}.` : null;
}

/** A credit that only lowers the payment is settled with its invoice and has no payment of its own. */
function followsInvoice(invoices: readonly Invoice[], id: string): string | null {
  const origin = invoices.find((invoice) => invoice.id === id)?.creditOf;
  if (!origin || origin.refund) return null;
  return `Tenhle dobropis jen snižuje, kolik zbývá zaplatit. Zaplacení označ u faktury ${origin.number}.`;
}

function nothingToPay(invoices: readonly Invoice[], id: string): string | null {
  const invoice = invoices.find((i) => i.id === id);
  if (!invoice || invoice.paid || creditBalances(invoices).get(id)?.owedCents !== 0) return null;
  const credits = creditsOf(invoices, id);
  const numbers = credits.map(({ number }) => number).join(', ');
  const [by, them] = credits.length === 1 ? ['dobropisem', 'dobropis'] : ['dobropisy', 'dobropisy'];
  return (
    `Faktura je celá zrušená ${by} ${numbers}, není co platit. Jestli zákazník přece zaplatil, smaž ${them}, ` +
    `označ fakturu jako zaplacenou a ${them} vystav znovu.`
  );
}

export function paidLock(invoices: readonly Invoice[], id: string, paidAt: string | null): string | null {
  const follows = followsInvoice(invoices, id);
  if (follows) return follows;
  if (paidAt !== null) return nothingToPay(invoices, id);
  const refunds = creditsOf(invoices, id).filter(({ creditOf }) => creditOf?.refund);
  if (refunds.length === 0) return null;
  return `Za tuhle fakturu vracíš peníze, proto musí zůstat zaplacená. ${deleteFirst(refunds)}, pak zaplacení zruš.`;
}

export function paidDateLock(invoices: readonly Invoice[], id: string): string | null {
  return followsInvoice(invoices, id);
}

export function reminderLock(invoices: readonly Invoice[], id: string): string | null {
  const invoice = invoices.find((i) => i.id === id);
  return invoice && isCreditNote(invoice) ? 'U dobropisu není co upomínat, zákazník podle něj nic neplatí.' : null;
}
