import { bankName } from './czechBanks';
import {
  czechAccountToIban,
  formatCzechAccount,
  isValidIban,
  passesNumberCheck,
  passesPrefixCheck,
  type CzechAccount,
} from './czechIban';

export type AccountProblem =
  | 'unreadable'
  | 'missingDash'
  | 'prefixLong'
  | 'numberLong'
  | 'numberShort'
  | 'missingBank'
  | 'bankLength'
  | 'unknownBank'
  | 'zero'
  | 'prefixCheck'
  | 'numberCheck'
  | 'ibanShort'
  | 'ibanLong'
  | 'ibanCheck'
  | 'ibanAccount'
  | 'foreign';

export type AccountReading =
  | { state: 'empty' }
  | { state: 'valid'; account: CzechAccount; iban: string; bank: string }
  | { state: 'problem'; problem: AccountProblem };

// Right-to-left controls are not here, so they make the text unreadable: they could show the digits in another order
// than they are read.
const INVISIBLE = /[\u00ad\u200b-\u200e\u202a\u202c\u202d\u2060\u2066\u2068\u2069\ufeff]/g;
const DASHES = /[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]/g;
const SLASHES = /[\u2044\u2215\uff0f\\]/g;
const LABEL = /^(?:číslo\s+účtu|č\.?\s*ú(?:čtu|\.)?|účet|bankovní\s+spojení|iban)\s*[:.]?\s*/i;
const ONLY_ZEROS = /^0+$/;
/** ISO 13616: a country, two check digits and 11 to 30 letters or digits. */
const ANY_IBAN = /^[a-z]{2}\d{2}[a-z\d]{11,30}$/i;

const problem = (reason: AccountProblem): AccountReading => ({ state: 'problem', problem: reason });

/** A space where the dash belongs: "19 27/0800" would otherwise pay the account 1927 instead of 19-27. */
function lacksDash(text: string): boolean {
  if (text.includes('-')) return false;
  const [beforeBank = ''] = text.split('/');
  const groups = beforeBank.trim().split(/\s+/);
  // More than a prefix and a number hold; also keeps a long pasted text from being tried at every gap.
  if (groups.join('').length > 16) return false;
  return groups.some((_, gap) => {
    const prefix = groups.slice(0, gap).join('');
    const number = groups.slice(gap).join('');
    return (
      /^\d{1,6}$/.test(prefix) && /^\d{2,10}$/.test(number) && passesPrefixCheck(prefix) && passesNumberCheck(number)
    );
  });
}

/** The reading of parts that passed every check but the one for the bank. */
function readChecked(prefix: string, number: string, bankCode: string): AccountReading {
  const bank = bankName(bankCode);
  if (bank === null) return problem('unknownBank');
  const account = {
    prefix: prefix.replace(/^0+/, ''),
    // The shortest account number has two digits.
    number: number.replace(/^0+(?=\d{2})/, ''),
    bankCode,
  };
  const iban = czechAccountToIban(formatCzechAccount(account));
  return iban === null ? problem('unreadable') : { state: 'valid', account, iban, bank };
}

function readIban(iban: string): AccountReading {
  const digits = iban.slice(2);
  if (/\D/.test(digits)) return problem('unreadable');
  if (digits.length < 22) return problem('ibanShort');
  if (digits.length > 22) return problem('ibanLong');
  const check = Number(digits.slice(0, 2));
  // ISO 13616 gives check digits 02 to 98; 00, 01 and 99 can pass mod 97 as well.
  if (check < 2 || check > 98 || !isValidIban(iban)) return problem('ibanCheck');
  const bankCode = digits.slice(2, 6);
  const prefix = digits.slice(6, 12);
  const number = digits.slice(12);
  if (ONLY_ZEROS.test(number)) return problem('zero');
  if (!passesPrefixCheck(prefix) || !passesNumberCheck(number)) return problem('ibanAccount');
  return readChecked(prefix, number, bankCode);
}

function readNational(text: string): AccountReading {
  if (lacksDash(text)) return problem('missingDash');
  const match = /^(?:(\d+)-)?(\d*)(?:\/(\d*))?$/.exec(text.replace(/\s/g, ''));
  if (!match) return problem('unreadable');
  const [, prefix = '', number = '', bankCode = ''] = match;
  if (prefix.length > 6) return problem('prefixLong');
  if (number.length > 10) return problem('numberLong');
  if (number.length < 2) return problem('numberShort');
  if (bankCode === '') return problem('missingBank');
  if (bankCode.length !== 4) return problem('bankLength');
  if (ONLY_ZEROS.test(number)) return problem('zero');
  if (!passesPrefixCheck(prefix)) return problem('prefixCheck');
  if (!passesNumberCheck(number)) return problem('numberCheck');
  return readChecked(prefix, number, bankCode);
}

/**
 * Reads a Czech account as people write it: "19-2000145399/0800" with any spaces, or a Czech IBAN, either one after a
 * label such as "č. ú.". Anything else is a problem with its reason; nothing is left out or guessed.
 */
export function readBankAccount(text: string): AccountReading {
  // A space, not nothing: a soft hyphen can stand for the dash of "19-27", and the joined 1927 is another account.
  const clean = text.replace(INVISIBLE, ' ').replace(DASHES, '-').replace(SLASHES, '/').trim();
  if (clean === '') return { state: 'empty' };
  const written = clean.replace(LABEL, '');
  if (written === '') return problem('unreadable');
  const compact = written.replace(/\s/g, '');
  if (/^cz/i.test(compact)) return readIban(compact.toUpperCase());
  if (ANY_IBAN.test(compact)) return problem('foreign');
  return readNational(written);
}

/** The parts as one text, also when some are missing ("19-", "/0800"). */
export function accountPartsText({ prefix, number, bankCode }: CzechAccount): string {
  return `${prefix ? `${prefix}-` : ''}${number}${bankCode ? `/${bankCode}` : ''}`;
}
