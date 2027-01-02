import type { CatalogItem, Invoice, Party } from '../domain/invoice';
import type { StoredLogo } from '../domain/logos';
import type { SupplierProfile } from '../domain/supplierProfile';

// A change of the stored shape that an Invoo already released would refuse to read has to raise this number: a
// higher version is recognised and left alone, while text that is merely unreadable is ignored by an open tab and
// replaced by its next save. An added field raises it too: an older version would read the data without that field
// and drop it with its next save (the reason for versions 4 and 5). Version 6 added the reverse charge as a value of
// an item's `vatRate`. Version 7 added credit notes, invoices with `creditOf`: an older version would count them as
// income. Version 8 added prices with VAT (`pricesWithVat` of an invoice and of a saved item): an older version would
// add VAT to them once more.
export const CURRENT_VERSION = 8;

/** Everything Invoo keeps, as stored under `invoo.data.v3` (the key kept its name) and written to a backup file. */
export interface AppData {
  version: typeof CURRENT_VERSION;
  supplier: SupplierProfile | null;
  invoices: Invoice[];
  customers: Party[];
  items: CatalogItem[];
  /** Each logo once; only the ones the profile or an invoice uses are kept. */
  logos: StoredLogo[];
  lastBackupAt: string | null;
}

export function emptyAppData(): AppData {
  return {
    version: CURRENT_VERSION,
    supplier: null,
    invoices: [],
    customers: [],
    items: [],
    logos: [],
    lastBackupAt: null,
  };
}
