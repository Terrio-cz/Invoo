import { creditBalances } from '../domain/creditBalance';
import { formatCzechDate } from '../domain/dates';
import type { Invoice } from '../domain/invoice';
import { getStatus } from '../domain/invoiceStatus';
import { invoiceTotals } from '../domain/invoiceTotals';
import { formatCzk } from '../domain/money';
import type { MailText } from './mailtoLink';

/** Invoice data stays on its line of the text; the no-break spaces of an amount become plain ones too. */
function oneLine(value: string): string {
  return value.replace(/[\s\p{Control}]+/gu, ' ').trim();
}

/** The polite Czech reminder for an overdue invoice; null when nothing is overdue or owed. */
export function paymentReminder(invoice: Invoice, today: string, credits: readonly Invoice[]): MailText | null {
  const balance = creditBalances([invoice, ...credits]).get(invoice.id);
  const owedCents = balance?.owedCents ?? invoiceTotals(invoice).totalCents;
  if (getStatus(invoice, today, balance) !== 'overdue' || owedCents <= 0) return null;
  // The credit notes that lower the payment explain why the amount differs from the one on the invoice.
  const lowering = credits.filter(({ creditOf }) => creditOf?.id === invoice.id && !creditOf.refund);
  const deducted =
    lowering.length === 0
      ? ''
      : ` po odečtení ${lowering.length === 1 ? 'dobropisu' : 'dobropisů'} ${lowering.map((c) => oneLine(c.number)).join(', ')}`;
  const number = oneLine(invoice.number);
  const account = oneLine(invoice.supplier.bankAccount);
  const variableSymbol = oneLine(invoice.variableSymbol);
  const supplier = oneLine(invoice.supplier.party.name);
  const body = [
    'Dobrý den,',
    '',
    `dovoluji si Vám připomenout fakturu ${number}, u které podle mé evidence zatím chybí úhrada.`,
    '',
    `Částka: ${oneLine(formatCzk(owedCents))}${deducted}`,
    `Datum splatnosti: ${formatCzechDate(invoice.dueDate)}`,
    ...(account ? [`Účet: ${account}`] : []),
    ...(variableSymbol ? [`Variabilní symbol: ${variableSymbol}`] : []),
    '',
    'Pokud platba mezitím odešla, považujte prosím tuto zprávu za bezpředmětnou. ' +
      'V opačném případě prosím o úhradu v nejbližších dnech.',
    '',
    'Děkuji a přeji hezký den',
    ...(supplier ? [supplier] : []),
  ];
  return { subject: `Připomínka platby: faktura ${number}`, body: body.join('\n') };
}
