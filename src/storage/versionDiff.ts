import type { AppData } from './appData';
import { canonicalText } from './syncDecision';

/** What tells two versions of the data apart; invoices are matched by id and named by number. */
export interface VersionDiff {
  supplier: boolean;
  customers: boolean;
  items: boolean;
  logos: boolean;
  changedInvoices: string[];
  onlyLocal: string[];
  onlyFile: string[];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function versionDiff(localData: AppData, fileData: AppData): VersionDiff {
  // Both as the reader builds them, so that the order of keys makes no difference.
  const local = JSON.parse(canonicalText(localData)) as AppData;
  const file = JSON.parse(canonicalText(fileData)) as AppData;
  const here = new Map(local.invoices.map((invoice) => [invoice.id, invoice]));
  const there = new Map(file.invoices.map((invoice) => [invoice.id, invoice]));
  const numbers = (invoices: AppData['invoices']) => invoices.map((invoice) => invoice.number);
  return {
    supplier: !same(local.supplier, file.supplier),
    customers: !same(local.customers, file.customers),
    items: !same(local.items, file.items),
    logos: !same(local.logos, file.logos),
    changedInvoices: numbers(local.invoices.filter((i) => there.has(i.id) && !same(i, there.get(i.id)))),
    onlyLocal: numbers(local.invoices.filter((i) => !there.has(i.id))),
    onlyFile: numbers(file.invoices.filter((i) => !here.has(i.id))),
  };
}
