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
 * The text an older Invoo stores for this data, which must hold no prices with VAT and before version 7 no credit
 * note: version 5 has no reverse charge, version 4 no discounts either, version 3 no sent and reminded dates either,
 * version 2 no looks and logos either.
 */
export function olderAppData(data: AppData, version: 2 | 3 | 4 | 5 | 6 | 7 = 2): string {
  const raw = JSON.parse(JSON.stringify(data)) as Raw;
  raw.version = version;
  if (version >= 5) return JSON.stringify(raw);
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
