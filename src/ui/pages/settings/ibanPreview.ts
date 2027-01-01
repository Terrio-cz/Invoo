import { czechAccountToIban, formatIban, isValidIban } from '../../../czech/czechIban';
import { profileAccount, type SupplierProfile } from '../../../domain/supplierProfile';

export function ibanPreview(profile: SupplierProfile): string {
  const account = profileAccount(profile);
  if (!account) return 'Doplň číslo účtu a banku, ať se na faktuře objeví QR platba.';
  const iban = czechAccountToIban(account);
  return iban && isValidIban(iban)
    ? `QR platba na faktuře je připravená. IBAN ${formatIban(iban)}`
    : 'Číslo účtu nesedí, zkontroluj ho.';
}
