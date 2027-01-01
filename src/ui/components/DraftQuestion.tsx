import type { Ref } from 'react';

interface DraftQuestionProps {
  ref?: Ref<HTMLDivElement>;
  /** Whom the waiting draft is for; empty when nobody is written in it. */
  customer: string;
  /** What the second answer says: how the new invoice begins once the waiting one is dropped. */
  discardLabel: string;
  onOpen: () => void;
  onDiscard: () => void;
}

/** The question before a new invoice would replace the draft that is under way. */
export function DraftQuestion({ ref, customer, discardLabel, onOpen, onDiscard }: DraftQuestionProps) {
  return (
    <div className="hero__ask" ref={ref} tabIndex={-1} role="group" aria-labelledby="draft-question">
      <p id="draft-question">
        {/* A company name often ends with its own full stop ("s.r.o."). */}
        Máš rozepsanou fakturu{customer ? ` pro ${customer.replace(/\.$/, '')}` : ''}. Co s ní?
      </p>
      <div className="hero__ask-actions">
        <button type="button" className="btn btn--light" onClick={onOpen}>
          Otevřít rozepsanou
        </button>
        <button type="button" className="btn btn--outline" onClick={onDiscard}>
          {discardLabel}
        </button>
      </div>
    </div>
  );
}
