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

const ALREADY_PAID = /\b(?:uhrazen|(?:za|pred)?placen|zaloh|vyrovnan|preveden)/;
const TRANSFER = /\bprevod/;
/** Paid in another way, even when the text also names a bank, the account or a QR code. */
const OTHER_WAY = /\b(?:kart|karet|inkas|dobirk|zapoc|sek(?:em|y)?\b|paypal)/;
const TO_ACCOUNT = /\b(?:prikaz|na ucet\b|bezhotov|bank(?!omat|ovk)|qr\b|transfer)/;
const PLAIN_TRANSFER = /^(?:bankovnim )?prevodem$/;

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Without diacritics and in lower case. */
function isTransfer(method: string): boolean {
  if (method === '') return true;
  if (ALREADY_PAID.test(method)) return false;
  return TRANSFER.test(method) || (!OTHER_WAY.test(method) && TO_ACCOUNT.test(method));
}

/**
 * An accounting program pays what the payment order says, so only a method that clearly is a bank transfer still to be
 * made, or none at all, gets one. Any other text goes to the note and the user is told: nobody then pays twice, or by
 * transfer what was agreed otherwise.
 */
export function isdocPayment({ paymentMethod, supplier }: Invoice): IsdocPayment {
  const method = paymentMethod.trim();
  const folded = fold(method);
  const notes = method === '' || PLAIN_TRANSFER.test(folded) ? [] : [`Způsob úhrady: ${method}`];
  if (!isTransfer(folded)) {
    const remark = 'V souboru nejsou údaje k platbě kvůli způsobu úhrady na faktuře. Ten je jen v poznámce.';
    return { account: null, notes, remark };
  }
  const typed = supplier.bankAccount.trim();
  if (typed === '') {
    return { account: null, notes, remark: 'Na faktuře chybí číslo účtu, proto není ani v souboru.' };
  }
  const unreadable = (remark: string) => ({ account: null, notes: [...notes, `Účet: ${typed}`], remark });
  const parts = parseCzechAccount(typed);
  if (!parts) return unreadable('Účet na faktuře není ve tvaru 123456789/0800, v souboru je jen v poznámce.');
  const iban = czechAccountToIban(typed);
  if (!iban) return unreadable('V čísle účtu na faktuře je nejspíš překlep, v souboru je jen v poznámce.');
  const id = parts.prefix ? `${parts.prefix}-${parts.number}` : parts.number;
  return { account: { id, bankCode: parts.bankCode, iban }, notes, remark: null };
}
