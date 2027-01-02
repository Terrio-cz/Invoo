import { InvoiceDetail } from './InvoiceDetail';

/** The page of one document of the list, an invoice or a credit note. */
export function DocumentDetail({ id }: { id: string }) {
  return <InvoiceDetail id={id} />;
}
