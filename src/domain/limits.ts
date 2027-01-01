// Shared by the editor and the backup validator. With these bounds the sums of one invoice stay below 2^53 haléře;
// a sum over many invoices has no such guarantee.
export const LIMITS = {
  // Above what a browser lets localStorage hold, so every backup of data Invoo could store also restores.
  fileBytes: 10 * 1024 * 1024,
  invoices: 10_000,
  customers: 5_000,
  catalog: 5_000,
  itemsPerInvoice: 200,
  creditsPerInvoice: 50,
  // How far the stored VAT of a credit note may be from the computed one. Each of the 50 credits of an invoice rounds
  // by at most half a haléř, so the last one never has to make up for more.
  creditVatCents: 50,
  text: 300,
  note: 2_000,
  registryNote: 500,
  quantity: 1_000_000,
  unitPriceCents: 100_000_000_000,
  lineCents: 1_000_000_000_000,
  // A logo is a data URL of at most this many characters; all of them together stay under 1 MB of the quota.
  logoChars: 50_000,
  logos: 20,
} as const;

export const FILE_TOO_LARGE = 'Soubor je příliš velký (nejvýš 10 MB).';
