import { browserStorage } from '../browserStorage';
import { saveSalesRecordAnswer } from '../salesRecordAnswer';
import { useLazyModule } from '../useLazyModule';
import { useOpenSalesRecord } from '../useOpenSalesRecord';

// Most visits have nothing to ask, so the card is not in the first load.
const loadCard = () => import('./SalesRecordCard');

/** The question about payments in person on the list, until it is answered and the explanation closed. */
export function SalesRecordNote({ onClose }: { onClose: () => void }) {
  const open = useOpenSalesRecord();
  const card = useLazyModule(open ? loadCard : null);
  if (!open || !card.module) return null;

  const { storage } = browserStorage();
  return (
    <card.module.SalesRecordCard
      answer={open.answer}
      onAnswer={(answer) => saveSalesRecordAnswer(storage, answer)}
      onClose={onClose}
    />
  );
}
