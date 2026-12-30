import type { AppData } from '../storage/appData';

interface RawInvoice {
  discount?: unknown;
  items: { discount?: unknown }[];
  appearance?: unknown;
  sentAt?: unknown;
  remindedAt?: unknown;
}

interface Raw {
  version: number;
  logos?: unknown;
  supplier: { appearance?: unknown } | null;
  invoices: RawInvoice[];
}

/**
 * The text an older Invoo stores for this data: version 4 has no discounts, version 3 no sent and reminded dates
 * either, version 2 no looks and logos either.
 */
export function olderAppData(data: AppData, version: 2 | 3 | 4 = 2): string {
  const raw = JSON.parse(JSON.stringify(data)) as Raw;
  raw.version = version;
  for (const invoice of raw.invoices) {
    delete invoice.discount;
    for (const item of invoice.items) delete item.discount;
    if (version === 4) continue;
    delete invoice.sentAt;
    delete invoice.remindedAt;
    if (version === 2) delete invoice.appearance;
  }
  if (version === 2) {
    delete raw.logos;
    delete raw.supplier?.appearance;
  }
  return JSON.stringify(raw);
}
