import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { VAT_TREATMENTS, type CatalogItem, type InvoiceItem } from '../../domain/invoice';
import { itemTotalCents } from '../../domain/invoiceTotals';
import { itemDiscountProblem } from '../../domain/invoiceValidation';
import { parseItemQuantity } from '../../domain/itemInput';
import { LIMITS } from '../../domain/limits';
import { formatCzk, formatQuantity } from '../../domain/money';
import { parseVatTreatment, vatLabel } from '../../domain/vatTreatment';
import { DecimalInput } from './DecimalInput';
import { DiscountInput } from './DiscountInput';
import { Field } from './Field';
import { discountHint } from '../vatNote';
import { IconTrash } from './Icons';

const FIRST_PICKS = 5;

interface ItemTrayProps {
  item: InvoiceItem;
  index: number;
  /** Whether the amounts of this item include VAT, for a VAT payer; null for the others. */
  vatNote: string | null;
  removable: boolean;
  catalog: CatalogItem[];
  /** The price picking a saved item fills in, which it does only while the row has none. */
  priceOf: (entry: CatalogItem) => number;
  priceEmpty: boolean;
  onChange: (changes: Partial<InvoiceItem>) => void;
  onPick: (entry: CatalogItem) => void;
  onRemove: () => void;
}

/** What the sentence does not say about an item: how many, the unit, the VAT rate and a discount. */
export function ItemTray({
  item,
  index,
  vatNote,
  removable,
  catalog,
  priceOf,
  priceEmpty,
  onChange,
  onPick,
  onRemove,
}: ItemTrayProps) {
  const [discounting, setDiscounting] = useState(false);
  const [all, setAll] = useState(false);
  const known = useRef<HTMLDivElement>(null);
  const blank = item.description.trim() === '';
  const vatPayer = vatNote !== null;
  const picks = all ? catalog : catalog.slice(0, FIRST_PICKS);

  return (
    <>
      <h2>{index === 0 ? 'Za co je faktura?' : `Položka ${index + 1}`}</h2>
      {blank && catalog.length > 0 ? (
        <div className="picks" role="group" aria-label="Co už znáš z dřívějška" ref={known}>
          {picks.map((entry) => (
            <button key={entry.description} type="button" className="pick" onClick={() => onPick(entry)}>
              <span className="pick__text">
                <strong>{entry.description}</strong>
                {priceEmpty ? (
                  <span>
                    {formatCzk(priceOf(entry))} za {entry.unit || 'kus'}
                  </span>
                ) : null}
              </span>
            </button>
          ))}
          {catalog.length > picks.length ? (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                // The button leaves with the click: the focus goes on to the first item it brought.
                flushSync(() => setAll(true));
                known.current?.querySelectorAll<HTMLElement>('.pick')[FIRST_PICKS]?.focus();
              }}
            >
              Ukázat další
            </button>
          ) : null}
        </div>
      ) : null}
      <div className={`tray__row${vatPayer ? ' tray__row--vat' : ''}`}>
        <Field label="Kolikrát" htmlFor={`i-qty-${item.id}`}>
          <DecimalInput
            id={`i-qty-${item.id}`}
            value={item.quantity}
            format={formatQuantity}
            parse={parseItemQuantity}
            onCommit={(quantity) => onChange({ quantity })}
            invalidHint="Zadej číslo do 1 000 000, nejvýš 6 desetinných míst."
          />
        </Field>
        <Field label="Čeho" htmlFor={`i-unit-${item.id}`}>
          <input
            id={`i-unit-${item.id}`}
            className="input"
            maxLength={LIMITS.text}
            value={item.unit}
            onChange={(event) => onChange({ unit: event.target.value })}
          />
        </Field>
        {vatPayer ? (
          <Field label="DPH" htmlFor={`i-vat-${item.id}`}>
            <select
              id={`i-vat-${item.id}`}
              className="input"
              value={item.vatRate}
              onChange={(event) => {
                const vatRate = parseVatTreatment(event.target.value);
                if (vatRate !== null) onChange({ vatRate });
              }}
            >
              {VAT_TREATMENTS.map((treatment) => (
                <option key={treatment} value={treatment}>
                  {vatLabel(treatment)}
                  {treatment === 'reverseCharge' ? ' (daň odvede zákazník)' : ''}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <p className="tray__total">
          <span>Celkem{vatPayer ? ` ${vatNote}` : ''}</span>
          <strong className="money">{formatCzk(itemTotalCents(item))}</strong>
        </p>
      </div>
      {discounting || item.discount ? (
        <Field
          label="Sleva"
          htmlFor={`i-discount-${item.id}`}
          className="tray__discount"
          hint={vatPayer ? discountHint(vatNote) : undefined}
          error={itemDiscountProblem(item)}
        >
          <DiscountInput
            id={`i-discount-${item.id}`}
            value={item.discount}
            kindLabel="Typ slevy"
            onChange={(discount) => {
              // A discount that was there from the start is cleared to write another: its field stays too.
              setDiscounting(true);
              onChange({ discount });
            }}
          />
        </Field>
      ) : null}
      <div className="tray__quiet">
        {discounting || item.discount ? null : (
          <button
            type="button"
            className="btn btn--ghost"
            aria-label={`Přidat slevu na položku ${index + 1}`}
            onClick={() => {
              flushSync(() => setDiscounting(true));
              document.getElementById(`i-discount-${item.id}`)?.focus();
            }}
          >
            Přidat slevu
          </button>
        )}
        {removable ? (
          <button
            type="button"
            className="btn btn--ghost"
            aria-label={`Odebrat položku ${index + 1}`}
            onClick={onRemove}
          >
            <IconTrash size={18} />
            Odebrat
          </button>
        ) : null}
      </div>
    </>
  );
}
