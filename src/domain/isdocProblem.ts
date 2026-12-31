import type { Invoice } from './invoice';
import { findInvoiceProblem } from './invoiceValidation';

export interface IsdocProblem {
  message: string;
  /** Where the user can fix it. */
  fixIn: 'invoice' | 'settings';
}

/** Why the invoice cannot be exported, or null. Whatever may be saved has everything the format requires. */
export function isdocProblem(invoice: Invoice): IsdocProblem | null {
  const problem = findInvoiceProblem(invoice);
  if (!problem) return null;
  if (problem.field === 'supplier') {
    const required = `název, ulice, město a IČO${invoice.supplier.vatPayer ? ', u plátce DPH i DIČ' : ''}`;
    return {
      message: `Faktuře chybí tvoje údaje: ${required}. Doplň je v Nastavení, potom fakturu otevři přes Upravit a ulož.`,
      fixIn: 'settings',
    };
  }
  if (problem.field === 'total') {
    return { message: 'ISDOC jde vytvořit jen pro fakturu s kladnou částkou.', fixIn: 'invoice' };
  }
  return { message: `${problem.message} Pak zkus ISDOC stáhnout znovu.`, fixIn: 'invoice' };
}
