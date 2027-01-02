import type { Invoice } from '../domain/invoice';
import type { AppData } from './appData';
import { withoutMarks } from './invoiceMarks';

/** For the invoices of one AppData, what tells each from every other invoice there can be. */
export type InvoiceFingerprints = ReadonlyMap<Invoice, string>;

/** 12 bytes of SHA-256 in base64. */
export const FINGERPRINT = /^[A-Za-z0-9+/]{16}$/;

// A field a later Invoo adds is empty in the invoices written before it, and must not make them other invoices.
const withoutEmpty = (_key: string, value: unknown) =>
  value === null || value === '' || value === false ? undefined : value;

/**
 * The fingerprint of each invoice: its id, number and all it says, without the marks the user adds later, and with the
 * picture of its logo instead of the id, which means another logo elsewhere. Null where the browser gives no SHA-256
 * (an address without https).
 */
export async function invoiceFingerprints({ invoices, logos }: AppData): Promise<InvoiceFingerprints | null> {
  try {
    const { subtle } = crypto;
    const print = async (text: string) => {
      const hash = new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode(text)));
      return btoa(String.fromCharCode(...hash.slice(0, 12)));
    };
    const pictures = new Map(
      await Promise.all(logos.map(async ({ id, dataUrl }) => [id, await print(dataUrl)] as const)),
    );
    const prints = await Promise.all(
      invoices.map((invoice) => {
        const logoId = pictures.get(invoice.appearance.logoId ?? '') ?? null;
        const written = { ...withoutMarks(invoice), appearance: { ...invoice.appearance, logoId } };
        return print(JSON.stringify(written, withoutEmpty));
      }),
    );
    return new Map(invoices.map((invoice, i) => [invoice, prints[i] ?? '']));
  } catch {
    return null;
  }
}
