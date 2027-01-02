import { useSyncExternalStore } from 'react';
import { asksAboutSales } from '../domain/salesRecords';
import { browserStorage } from './browserStorage';
import { todayIso } from './clock';
import { readSalesRecordAnswer, subscribeSalesRecordAnswer } from './salesRecordAnswer';
import { useStore } from './StoreProvider';

/** What the sales card of the list has still to say: the question (null), the explanation, or nothing at all. */
export function useOpenSalesRecord(): { answer: 'onSite' | null } | null {
  const { data } = useStore();
  const { storage } = browserStorage();
  const read = () => readSalesRecordAnswer(storage);
  const answer = useSyncExternalStore(subscribeSalesRecordAnswer, read, read);
  if (answer === 'remote' || answer === 'read' || !asksAboutSales(data.invoices, todayIso())) return null;
  return { answer };
}
