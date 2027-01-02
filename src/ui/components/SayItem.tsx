import { useRef } from 'react';
import type { CatalogItem, InvoiceItem } from '../../domain/invoice';
import { parseItemPrice } from '../../domain/itemInput';
import { LIMITS } from '../../domain/limits';
import { formatQuantity } from '../../domain/money';
import { nameKey } from '../../domain/nameKey';
import { onEnter } from '../onEnter';
import { priceText } from '../sayText';
import { DecimalInput } from './DecimalInput';
import { Grow } from './Grow';

interface SayItemProps {
  item: InvoiceItem;
  index: number;
  /** What the sentence writes right after the item's name: a comma, " a" or the full stop. */
  after: ',' | ' a' | '.';
  active: boolean;
  /** Whether the price includes VAT, for a VAT payer; null for the others. */
  vatNote: string | null;
  catalog: CatalogItem[];
  catalogList: string;
  onFocus: () => void;
  onNext: () => void;
  /** No price was written, which the item cannot tell from a written 0. */
  priceEmpty: boolean;
  /** The refused save points at the price. */
  priceInvalid: boolean;
  /** An empty string when the price field is emptied. */
  onPrice: (cents: number | '') => void;
  onChange: (changes: Partial<InvoiceItem>) => void;
  /**
   * The user chose a catalog item, or left the field with another one's name in it. `unnamed`: the item had no name
   * when the field was entered.
   */
  onPick: (description: string, entry: CatalogItem, leaving: boolean, unnamed: boolean) => void;
  error: string | null;
}

/** One item inside the sentence: "28 500 Kč za vizuální identitu". Count, unit and the rest are in its tray. */
export function SayItem(props: SayItemProps) {
  const { item, index, after, active, vatNote, catalog, catalogList, onFocus, onNext, onChange, onPick, error } = props;
  const { priceEmpty, priceInvalid, onPrice } = props;
  /** The name the field was entered with, or the one chosen since; null outside a visit of the field. */
  const enteredName = useRef<string | null>(null);
  const description = useRef<HTMLInputElement>(null);
  const catalogEntry = (description: string) =>
    catalog.find((entry) => nameKey(entry.description) === nameKey(description));
  const which = index === 0 ? '' : `, položka ${index + 1}`;
  const count = formatQuantity(item.quantity);

  // Typing never picks: a name typed through, or a typo taken back, would overwrite the row's rate and price.
  const changeDescription = (description: string, event: Event) => {
    // A choice from the datalist is not typing: a plain Event, or an InputEvent that replaces the text.
    const chosen = !(event instanceof InputEvent) || !event.inputType || event.inputType === 'insertReplacementText';
    const entry = chosen ? catalogEntry(description) : undefined;
    if (!entry) return onChange({ description });
    const unnamed = (enteredName.current ?? nameKey(item.description)) === '';
    enteredName.current = nameKey(description);
    onPick(description, entry, false, unnamed);
  };

  const leaveDescription = (input: HTMLInputElement) => {
    // A switch to another window blurs a field that stays the active one: the user is still typing in it.
    if (document.activeElement === input) return;
    const entered = enteredName.current;
    enteredName.current = null;
    if (entered === null || nameKey(item.description) === entered) return;
    const entry = catalogEntry(item.description);
    if (entry) onPick(item.description, entry, true, entered === '');
  };

  return (
    <span className={`say__item${active ? ' is-active' : ''}`} onFocus={onFocus}>
      <span className="say__keep">
        {count === '1' ? null : <span className="say__count">{count} × </span>}
        <Grow text={priceEmpty ? 'kolik' : priceText(item.unitPriceCents)}>
          <DecimalInput<number | ''>
            id={`i-price-${item.id}`}
            aria-label={`${vatNote ? `Cena ${vatNote}` : 'Cena'} v korunách${which}`}
            aria-invalid={priceInvalid}
            aria-describedby={priceInvalid ? 'say-problem' : undefined}
            placeholder="kolik"
            value={priceEmpty ? '' : item.unitPriceCents}
            format={(cents) => (cents === '' ? '' : priceText(cents))}
            parse={(text) => (text.trim() === '' ? '' : parseItemPrice(text))}
            onCommit={onPrice}
            onNext={() => (item.description.trim() ? onNext() : description.current?.focus())}
            invalidHint="Napiš částku číslem do 1 000 000 000 Kč, nejvýš se 2 desetinnými místy."
          />
        </Grow>
        <span className="say__word"> Kč{vatNote ? ` ${vatNote}` : ''}</span>
      </span>
      <span className="say__word"> za </span>
      <span className="say__end">
        <Grow text={item.description || 'co'}>
          <input
            ref={description}
            id={`i-desc-${item.id}`}
            className="input"
            aria-label={`Za co fakturuješ${which}`}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'say-problem' : undefined}
            placeholder="co"
            list={catalogList}
            autoComplete="off"
            maxLength={LIMITS.text}
            value={item.description}
            onFocus={() => (enteredName.current ??= nameKey(item.description))}
            onChange={(event) => changeDescription(event.target.value, event.nativeEvent)}
            onBlur={(event) => leaveDescription(event.target)}
            onKeyDown={(event) => onEnter(event, onNext)}
          />
        </Grow>
        <span className="say__word">{after}</span>
      </span>
      {after === '.' ? null : ' '}
    </span>
  );
}
