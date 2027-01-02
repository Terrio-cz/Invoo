import { readBankAccount } from '../../../czech/bankAccountText';
import { formatIban } from '../../../czech/czechIban';
import { ACCOUNT_PROBLEMS } from '../../accountProblems';
import { partsText, sameParts, type AccountParts } from './accountEntry';

export interface AccountNote {
  tone: 'plain' | 'valid' | 'error';
  text: string;
}

const NO_ACCOUNT: AccountNote = { tone: 'plain', text: 'Doplň číslo účtu, ať se na faktuře objeví QR platba.' };

/** What the account in the form means for the invoice; a problem is an error only once the text is `judged`. */
export function accountNote(parts: AccountParts, stored: AccountParts, judged: boolean): AccountNote {
  const reading = readBankAccount(partsText(parts));
  if (reading.state === 'empty') return NO_ACCOUNT;
  if (reading.state === 'valid') {
    const iban = formatIban(reading.iban);
    return { tone: 'valid', text: `${reading.bank}. QR platba na faktuře je připravená. IBAN ${iban}` };
  }
  const text = ACCOUNT_PROBLEMS[reading.problem];
  if (sameParts(parts, stored)) {
    if (!parts.accountNumber || !parts.bankCode) return { tone: 'plain', text };
    if (reading.problem === 'unknownBank') {
      return {
        tone: 'plain',
        text: `Kód banky ${parts.bankCode} už v seznamu bank není. QR platba na faktuře zůstává, ale radši si účet ověř.`,
      };
    }
    return { tone: 'error', text };
  }
  return judged ? { tone: 'error', text } : NO_ACCOUNT;
}
