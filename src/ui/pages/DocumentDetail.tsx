import { useState } from 'react';
import { isCreditNote } from '../../domain/invoice';
import { useStore } from '../StoreProvider';
import { CreditDetail } from './CreditDetail';
import { InvoiceDetail } from './InvoiceDetail';

/** The page of one document of the list, an invoice or a credit note. */
export function DocumentDetail({ id }: { id: string }) {
  const { data } = useStore();
  const document = data.invoices.find((invoice) => invoice.id === id);
  // A document that disappears (deleted here or in another tab) keeps the page it had.
  const [credit, setCredit] = useState(() => document !== undefined && isCreditNote(document));
  if (document !== undefined && isCreditNote(document) !== credit) setCredit(!credit);
  return credit ? <CreditDetail id={id} /> : <InvoiceDetail id={id} />;
}
