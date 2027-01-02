import { settleCredits } from '../domain/creditBalance';
import { deleteLock, editLock, paidDateLock, paidLock, reminderLock } from '../domain/creditLock';
import { issueCreditNote, type CreditRequest } from '../domain/creditNote';
import { importInvoices, type ImportedInvoice } from '../domain/importedRecords';
import type { Invoice, Party } from '../domain/invoice';
import type { InvoiceMark } from '../domain/invoiceMark';
import { pruneLogos, saveSupplierLogo } from '../domain/logos';
import { storeMerged } from '../domain/partyMerge';
import {
  correctMarkDate,
  deleteCatalogItem,
  deleteCustomer,
  deleteInvoice,
  saveInvoice,
  setPaid,
  setReminded,
  setSent,
} from '../domain/records';
import type { SupplierProfile } from '../domain/supplierProfile';
import type { AppData } from './appData';

export type AppAction =
  /** `create`: a new invoice, refused when its number or id is taken; otherwise it replaces the one with its id. */
  | { type: 'invoice/save'; invoice: Invoice; now: string; create: boolean }
  /** All of them or none: refused when a number is taken or there is no room (see changeAppStore for the storage). */
  | { type: 'invoices/import'; invoices: ImportedInvoice[]; now: string }
  /** `expectedTotalCents`: the negative total the user confirmed; refused when the invoice gives another one now. */
  | { type: 'creditNote/issue'; request: CreditRequest; expectedTotalCents: number; now: string }
  | { type: 'invoice/delete'; id: string }
  | { type: 'invoice/setPaid'; id: string; paidAt: string | null }
  | { type: 'invoice/setSent'; id: string; sentAt: string | null }
  | { type: 'invoice/setReminded'; id: string; remindedAt: string | null }
  /** `today` bounds the date: a mark cannot be in the future. */
  | { type: 'invoice/correctMarkDate'; id: string; mark: InvoiceMark; date: string; today: string }
  /** `logo` is the data URL of the profile's logo, null for none; the profile's own logoId is replaced. */
  | { type: 'supplier/save'; supplier: SupplierProfile; logo: string | null }
  | { type: 'customer/delete'; customer: Party }
  | { type: 'catalog/delete'; description: string }
  | { type: 'backup/exported'; at: string }
  | { type: 'backup/restore'; data: AppData }
  | { type: 'data/reload'; data: AppData }
  /** `completed` only fills in customers that are still saved: one another tab deleted meanwhile must not come back. */
  | { type: 'customers/import'; added: Party[]; completed: Party[] };

/** An invoice naming a logo that is no longer stored (removed in another tab) is saved without one. */
function withKnownLogo<T extends Pick<Invoice, 'appearance'>>(data: AppData, invoice: T): T {
  const { logoId } = invoice.appearance;
  if (logoId === null || data.logos.some((logo) => logo.id === logoId)) return invoice;
  return { ...invoice, appearance: { ...invoice.appearance, logoId: null } };
}

/** Said when an action names an invoice that is no longer in the data: another tab deleted it meanwhile. */
export const INVOICE_GONE = 'Tahle faktura už mezi uloženými není, nejspíš ji mezitím smazala jiná záložka.';

function known(data: AppData, id: string): AppData {
  if (!data.invoices.some((invoice) => invoice.id === id)) throw new Error(INVOICE_GONE);
  return data;
}

function allow(lock: string | null): void {
  if (lock !== null) throw new Error(lock);
}

/** What an action did: the new data, or the same data and the Czech reason it could not be applied. */
export interface AppliedAction {
  data: AppData;
  problem: string | null;
}

function change(data: AppData, action: AppAction): AppData {
  switch (action.type) {
    case 'invoice/save': {
      // First, so that a new invoice offered the id of a saved one hears about that and not about its credit note.
      const saved = saveInvoice(data, withKnownLogo(data, action.invoice), action.now, action.create);
      allow(editLock(data.invoices, action.invoice));
      return pruneLogos(saved);
    }
    case 'creditNote/issue':
      return issueCreditNote(data, action.request, action.expectedTotalCents, action.now);
    case 'invoices/import': {
      const invoices = action.invoices.map((invoice) => withKnownLogo(data, invoice));
      return importInvoices(data, invoices, action.now);
    }
    case 'invoice/delete':
      allow(deleteLock(known(data, action.id).invoices, action.id));
      return pruneLogos(deleteInvoice(data, action.id));
    case 'invoice/setPaid':
      allow(paidLock(known(data, action.id).invoices, action.id, action.paidAt));
      return settleCredits(setPaid(data, action.id, action.paidAt), action.id);
    case 'invoice/setSent':
      return setSent(known(data, action.id), action.id, action.sentAt);
    case 'invoice/setReminded':
      allow(reminderLock(known(data, action.id).invoices, action.id));
      return setReminded(data, action.id, action.remindedAt);
    case 'invoice/correctMarkDate':
      if (action.mark === 'paid') allow(paidDateLock(known(data, action.id).invoices, action.id));
      return settleCredits(
        correctMarkDate(known(data, action.id), action.id, action.mark, action.date, action.today),
        action.id,
      );
    case 'supplier/save':
      return saveSupplierLogo(data, action.supplier, action.logo);
    case 'customer/delete':
      return deleteCustomer(data, action.customer);
    case 'catalog/delete':
      return deleteCatalogItem(data, action.description);
    case 'backup/exported':
      return { ...data, lastBackupAt: action.at };
    case 'backup/restore':
    case 'data/reload':
      return action.data;
    case 'customers/import': {
      // As written, not by the customer's key: older data may hold two customers that one key stands for.
      const written = ({ ico, name }: Party) => JSON.stringify([ico, name]);
      const saved = new Set(data.customers.map(written));
      const completed = action.completed.filter((customer) => saved.has(written(customer)));
      return { ...data, customers: storeMerged(data.customers, [...action.added, ...completed]) };
    }
  }
}

/**
 * Pure. The UI validates before dispatching, but against the data it showed: the same action may meet other data
 * (another tab stored an invoice with that number, deleted the invoice, or took the last free logo slot). Then the
 * data is left as it is and the reason is reported.
 */
export function applyAppAction(data: AppData, action: AppAction): AppliedAction {
  try {
    return { data: change(data, action), problem: null };
  } catch (error) {
    return { data, problem: error instanceof Error ? error.message : 'Změnu se nepodařilo provést.' };
  }
}

export function appReducer(data: AppData, action: AppAction): AppData {
  return applyAppAction(data, action).data;
}
