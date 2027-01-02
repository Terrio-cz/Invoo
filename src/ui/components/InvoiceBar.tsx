import { formatCzk } from '../../domain/money';
import { IconDownload, IconEye, IconPencil } from './Icons';

interface InvoiceBarProps {
  totalCents: number;
  /** A refused save points at the sum. */
  sumError: boolean;
  view: 'form' | 'preview';
  printable: boolean;
  /** Nothing is missing, so "Hotovo" is the step to take. */
  complete: boolean;
  onView: (view: 'form' | 'preview') => void;
  onPdf: () => void;
  onSave: () => void;
}

/** The sum and the buttons that stay at the bottom of the invoice form. */
export function InvoiceBar({
  totalCents,
  sumError,
  view,
  printable,
  complete,
  onView,
  onPdf,
  onSave,
}: InvoiceBarProps) {
  return (
    <div className="savebar">
      <p id="items-sum" className={`savebar__sum${sumError ? ' items__sum--error' : ''}`} tabIndex={-1}>
        <span>
          Celkem<span className="savebar__word"> k úhradě</span>
        </span>{' '}
        <strong className="money">{formatCzk(totalCents)}</strong>
      </p>
      <div className="savebar__actions">
        <button
          type="button"
          className="btn btn--light savebar__look"
          onClick={() => onView(view === 'form' ? 'preview' : 'form')}
        >
          {view === 'form' ? <IconEye size={20} /> : <IconPencil size={20} />}
          {view === 'form' ? 'Náhled' : 'Zpět'}
        </button>
        {printable ? (
          <button
            type="button"
            className="btn btn--light savebar__pdf"
            onClick={onPdf}
            title="Fakturu uloží a otevře tisk, kde zvolíš Uložit jako PDF."
          >
            <IconDownload size={20} />
            Stáhnout PDF
          </button>
        ) : null}
        {/* One orange button at a time: "Dál" until the sentence is whole, then this one. */}
        <button
          id="save"
          type="button"
          className={`btn ${complete ? 'btn--primary' : 'btn--light'}`}
          onClick={onSave}
          aria-label="Hotovo, uložit fakturu"
        >
          Hotovo
        </button>
      </div>
    </div>
  );
}
