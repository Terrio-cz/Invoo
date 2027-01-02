import { useState } from 'react';
import { asksAboutSales } from '../../domain/salesRecords';
import { browserStorage } from '../browserStorage';
import { todayIso } from '../clock';
import { readSalesRecordAnswer, saveSalesRecordAnswer, type SalesRecordAnswer } from '../salesRecordAnswer';
import { useStore } from '../StoreProvider';
import { useLazyModule } from '../useLazyModule';

// Most visits have nothing to ask, so the card is not in the first load.
const loadCard = () => import('./SalesRecordCard');

/** The question about payments in person on the list, until it is answered and the explanation closed. */
export function SalesRecordNote({ onClose }: { onClose: () => void }) {
  const { data } = useStore();
  const { storage } = browserStorage();
  const [answer, setAnswer] = useState(() => readSalesRecordAnswer(storage));
  const open = answer === null || answer === 'onSite' ? { answer } : null;
  const due = open !== null && asksAboutSales(data.invoices, todayIso());
  const card = useLazyModule(due ? loadCard : null);
  if (!due || !card.module) return null;

  const save = (next: SalesRecordAnswer) => {
    saveSalesRecordAnswer(storage, next);
    setAnswer(next);
  };
  return <card.module.SalesRecordCard answer={open.answer} onAnswer={save} onClose={onClose} />;
}
