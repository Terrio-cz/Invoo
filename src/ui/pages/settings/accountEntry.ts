import { accountPartsText, readBankAccount } from '../../../czech/bankAccountText';
import type { CzechAccount } from '../../../czech/czechIban';
import type { SupplierProfile } from '../../../domain/supplierProfile';

/**
 * The account as the form holds it. A text that is no account stands whole in `accountNumber`, the other two empty:
 * the form then counts as changed and the preview shows no account. Such parts must never be stored, the stored data
 * take digits only.
 */
export type AccountParts = Pick<SupplierProfile, 'accountPrefix' | 'accountNumber' | 'bankCode'>;

const partsOf = ({ prefix, number, bankCode }: CzechAccount): AccountParts => ({
  accountPrefix: prefix,
  accountNumber: number,
  bankCode,
});

export function partsText({ accountPrefix, accountNumber, bankCode }: AccountParts): string {
  return accountPartsText({ prefix: accountPrefix, number: accountNumber, bankCode });
}

export function sameParts(a: AccountParts, b: AccountParts): boolean {
  return a.accountPrefix === b.accountPrefix && a.accountNumber === b.accountNumber && a.bankCode === b.bankCode;
}

/** What the form holds for a typed text. The text of the stored account gives it back exactly as it is stored. */
export function typedParts(text: string, stored: AccountParts): AccountParts {
  if (text === partsText(stored)) {
    return { accountPrefix: stored.accountPrefix, accountNumber: stored.accountNumber, bankCode: stored.bankCode };
  }
  const reading = readBankAccount(text);
  if (reading.state === 'valid') return partsOf(reading.account);
  return { accountPrefix: '', accountNumber: reading.state === 'empty' ? '' : text, bankCode: '' };
}

/** An account stored earlier may stay whatever it is; a changed one must be readable or empty. */
export function maySave(parts: AccountParts, stored: AccountParts): boolean {
  return sameParts(parts, stored) || readBankAccount(partsText(parts)).state !== 'problem';
}
