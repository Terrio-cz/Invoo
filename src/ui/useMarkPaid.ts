import { useToast } from './components/Toast';
import type { Invoice } from '../domain/invoice';
import { todayIso } from './clock';
import { useStore } from './StoreProvider';
import { paymentMessage, withStoredNote } from './texts';

/** Marks a document as paid today, for a credit note as money given back, and says what became of the change. */
export function useMarkPaid(): (invoice: Invoice) => void {
  const { dispatch } = useStore();
  const toast = useToast();
  return (invoice) => {
    // The day of the click, not of the last render: the page may have been open since yesterday.
    const done = dispatch({ type: 'invoice/setPaid', id: invoice.id, paidAt: todayIso() });
    const tone = done.result === 'stored' ? 'happy' : 'watch';
    toast(withStoredNote(paymentMessage(invoice, true), done), tone);
  };
}
