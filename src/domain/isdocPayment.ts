import { czechAccountToIban, parseCzechAccount } from '../czech/czechIban';
import type { Invoice } from './invoice';

export interface IsdocPayment {
  /** Where to send the money; null when the file must not carry a payment order. */
  account: { id: string; bankCode: string; iban: string } | null;
  /** What the paper says about the payment and the payment order cannot carry. */
  notes: string[];
  /** For the user: what the file does not carry as payment data. */
  remark: string | null;
}

const NOT_BY_TRANSFER = /\b(?:hotov|kart|dobirk|inkas|zapoc|sek(?:em|y)?\b)/;
const BY_TRANSFER = /prevod|\bna ucet\b|\bqr\b/;
const PLAIN_TRANSFER = /^(?:bankovnim )?prevodem$/;

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * ISDOC reads a missing payment order as "pay nothing", so only a method that surely is not a transfer (cash, card…)
 * goes without one; the paper prints the account in every other case.
 */
export function isdocPayment({ paymentMethod, supplier }: Invoice): IsdocPayment {
  const method = paymentMethod.trim();
  const folded = fold(method);
  const notes = method === '' || PLAIN_TRANSFER.test(folded) ? [] : [`Způsob úhrady: ${method}`];
  if (NOT_BY_TRANSFER.test(folded) && !BY_TRANSFER.test(folded)) return { account: null, notes, remark: null };
  const typed = supplier.bankAccount.trim();
  if (typed === '') {
    return { account: null, notes, remark: 'Na faktuře chybí číslo účtu, proto není ani v souboru.' };
  }
  const iban = czechAccountToIban(typed);
  const parts = parseCzechAccount(typed);
  if (!iban || !parts) {
    return {
      account: null,
      notes: [...notes, `Účet: ${typed}`],
      remark: 'Číslo účtu na faktuře není platné české číslo, v souboru je jen v poznámce.',
    };
  }
  const id = parts.prefix ? `${parts.prefix}-${parts.number}` : parts.number;
  return { account: { id, bankCode: parts.bankCode, iban }, notes, remark: null };
}
