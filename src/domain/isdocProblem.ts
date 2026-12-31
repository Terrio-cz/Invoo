import type { Invoice, Party, SupplierSnapshot } from './invoice';
import { findInvoiceProblem } from './invoiceValidation';

export interface IsdocProblem {
  message: string;
  /** Where the user can fix it. */
  fixIn: 'invoice' | 'settings';
}

const SUPPLIER_LABELS: [keyof Party, string][] = [
  ['name', 'název'],
  ['street', 'ulice'],
  ['city', 'město'],
  ['ico', 'IČO'],
  ['dic', 'DIČ'],
];

/** What isCompleteSupplier finds empty. */
function missingDetails({ party, vatPayer }: SupplierSnapshot): string {
  return SUPPLIER_LABELS.filter(([field]) => party[field].trim() === '' && (field !== 'dic' || vatPayer))
    .map(([, label]) => label)
    .join(', ');
}

/** Why the invoice cannot be exported, or null. Whatever may be saved has everything the format requires. */
export function isdocProblem(invoice: Invoice): IsdocProblem | null {
  const problem = findInvoiceProblem(invoice);
  if (!problem) return null;
  if (problem.field === 'supplier') {
    const missing = missingDetails(invoice.supplier);
    return {
      message: `Faktuře chybí tvoje údaje: ${missing}. Doplň je v Nastavení, potom fakturu otevři přes Upravit a ulož.`,
      fixIn: 'settings',
    };
  }
  if (problem.field === 'total') {
    return { message: 'ISDOC jde vytvořit jen pro fakturu s kladnou částkou.', fixIn: 'invoice' };
  }
  return { message: `${problem.message} Pak zkus ISDOC stáhnout znovu.`, fixIn: 'invoice' };
}
