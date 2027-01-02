import { formatCzechDate } from '../../domain/dates';
import { hasOwnIco } from '../../domain/ownSupplier';
import type { SupplierProfile } from '../../domain/supplierProfile';

/** Whose summary it is and the day it was made. */
export function SupplierLine({ profile, today }: { profile: SupplierProfile | null; today: string }) {
  const supplier = [profile?.party.name, profile && hasOwnIco(profile.party.ico) && `IČO ${profile.party.ico}`]
    .filter(Boolean)
    .join(', ');
  return (
    <p>
      {supplier && `${supplier} · `}Stav k {formatCzechDate(today)}
    </p>
  );
}
