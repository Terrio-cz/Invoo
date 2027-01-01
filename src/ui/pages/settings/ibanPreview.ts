import { czechAccountToIban, formatIban, isValidIban } from '../../../czech/czechIban';
import { profileAccount, type SupplierProfile } from '../../../domain/supplierProfile';

/** What the account written so far means for the QR code of the invoice. */
export function ibanPreview(profile: SupplierProfile): { state: 'missing' | 'invalid' | 'valid'; text: string } {
  const account = profileAccount(profile);
  if (!account) return { state: 'missing', text: 'Doplň číslo účtu a banku, ať se na faktuře objeví QR platba.' };
  const iban = czechAccountToIban(account);
  return iban && isValidIban(iban)
    ? { state: 'valid', text: `QR platba na faktuře je připravená. IBAN ${formatIban(iban)}` }
    : { state: 'invalid', text: 'Číslo účtu nesedí, zkontroluj ho.' };
}
