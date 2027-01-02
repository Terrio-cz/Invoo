import { useRef } from 'react';
import type { SalesRecordAnswer } from '../salesRecordAnswer';
import { useFocusAfterRemoval } from '../useFocusAfterRemoval';
import { SalesRecordAdvice } from './SalesRecordAdvice';
import { useToast } from './Toast';
import './salesRecords.css';

interface SalesRecordCardProps {
  /** Null asks the question; `onSite` explains until the explanation is closed. */
  answer: 'onSite' | null;
  onAnswer: (answer: SalesRecordAnswer) => void;
  /** Called when the answer makes the card and the focused button disappear. */
  onClose: () => void;
}

export function SalesRecordCard({ answer, onAnswer, onClose }: SalesRecordCardProps) {
  const toast = useToast();
  const heading = useRef<HTMLHeadingElement>(null);
  const onClick = useFocusAfterRemoval(() => heading.current?.focus({ preventScroll: true }));

  const finish = (final: 'remote' | 'read', message: string) => {
    onAnswer(final);
    toast(message);
    onClose();
  };

  return (
    <section className="card sales-record" aria-labelledby="sales-record-title" onClick={onClick}>
      {answer === null ? (
        <div className="sales-record__body" key="question">
          <h2 className="card__title" id="sales-record-title">
            Platí ti zákazníci na místě?
          </h2>
          <p>Třeba hotově, kartou nebo QR kódem, když se potkáte. Takové platby se od 1. ledna 2027 evidují (EET).</p>
          <div className="sales-record__actions">
            <button type="button" className="btn btn--outline btn--sm" onClick={() => onAnswer('onSite')}>
              Ano, i na místě
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => finish('remote', 'Dobře, víc se ptát nebudu. Změnit to můžeš v Nastavení.')}
            >
              Ne, jen převodem na dálku
            </button>
          </div>
        </div>
      ) : (
        <div className="sales-record__body" key="advice">
          <SalesRecordAdvice heading="h2" headingId="sales-record-title" headingRef={heading} />
          <div className="sales-record__actions">
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => finish('read', 'Najdeš to i v Nastavení.')}
            >
              Rozumím
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
