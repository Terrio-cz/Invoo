import { czechAccountToIban, formatIban, isValidIban } from '../../../czech/czechIban';
import { profileAccount, type SupplierProfile } from '../../../domain/supplierProfile';

export function ibanPreview(profile: SupplierProfile): string {
  const account = profileAccount(profile);
  if (!account) return 'Doplň číslo účtu a banku';
  const iban = czechAccountToIban(account);
  return iban && isValidIban(iban) ? formatIban(iban) : 'Číslo účtu neprošlo kontrolou.';
}
