import { memo, useRef, type ReactNode } from 'react';
import { asWritten } from '../../domain/asWritten';
import type { CatalogItem, Party } from '../../domain/invoice';
import { centsToInput } from '../../domain/money';
import { vatLabel } from '../../domain/vatTreatment';
import { useFocusAfterRemoval } from '../useFocusAfterRemoval';
import { IconPlus, IconTrash } from './Icons';

interface SavedRecordsProps {
  customers: Party[];
  items: CatalogItem[];
  /** What is asked about a new invoice for one of the customers; shown in that customer's row. */
  asked?: { customer: Party; question: ReactNode } | null;
  /** The way to bring customers from a file, above their list. */
  importCustomers?: ReactNode;
  onNewInvoice: (customer: Party) => void;
  onDeleteCustomer: (customer: Party) => void;
  onDeleteItem: (item: CatalogItem) => void;
}

function vatText({ vatRate, pricesWithVat }: CatalogItem): string {
  if (vatRate === 0) return '';
  if (vatRate === 'reverseCharge') return ` · ${vatLabel(vatRate)}`;
  return ` · ${pricesWithVat ? 'včetně ' : ''}DPH ${vatLabel(vatRate)}`;
}

/**
 * Keeps the focus in a list of saved records when a bin takes its own row away: on the bin that moved into its place,
 * after the last row on the heading of the list.
 */
function useFocusAfterBin() {
  const heading = useRef<HTMLHeadingElement>(null);
  const removedAt = useRef(0);
  const onClick = useFocusAfterRemoval(() => {
    const bins = heading.current?.parentElement?.querySelectorAll<HTMLElement>('.icon-btn');
    (bins?.[removedAt.current] ?? heading.current)?.focus();
  });
  const mark = (index: number) => {
    removedAt.current = index;
  };
  return [heading, onClick, mark] as const;
}

/**
 * The customers and items remembered from saved invoices, with a way to remove them. There may be thousands: typing in
 * the form around them must not redraw them, so it takes props that stay the same meanwhile.
 */
export const SavedRecords = memo(function SavedRecords({
  customers,
  items,
  asked = null,
  importCustomers,
  onNewInvoice,
  onDeleteCustomer,
  onDeleteItem,
}: SavedRecordsProps) {
  const [customerHeading, onCustomerClick, markCustomer] = useFocusAfterBin();
  const [itemHeading, onItemClick, markItem] = useFocusAfterBin();
  return (
    <>
      <section className="card saved" id="sekce-ulozene" tabIndex={-1} aria-labelledby="saved-customers">
        <h2 className="card__title" id="saved-customers" ref={customerHeading} tabIndex={-1}>
          Uložení odběratelé
        </h2>
        {importCustomers}
        {customers.length === 0 ? (
          <p className="field__hint">Odběratel se uloží sám, když uložíš fakturu.</p>
        ) : (
          // Not on the card: the import above the list looks after its own focus.
          <ul className="saved__list" onClick={onCustomerClick}>
            {customers.map((customer, index) => (
              <li key={asWritten(customer)} className="saved__row">
                <div className="saved__text">
                  <strong>{customer.name}</strong>
                  <span>{[customer.ico && `IČO ${customer.ico}`, customer.city].filter(Boolean).join(' · ')}</span>
                </div>
                <button type="button" className="btn btn--outline btn--sm" onClick={() => onNewInvoice(customer)}>
                  <IconPlus size={16} />
                  Nová faktura
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Smazat odběratele ${customer.name}`}
                  title="Smazat"
                  onClick={() => {
                    markCustomer(index);
                    onDeleteCustomer(customer);
                  }}
                >
                  <IconTrash />
                </button>
                {asked && asWritten(asked.customer) === asWritten(customer) ? asked.question : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card saved" aria-labelledby="saved-items" onClick={onItemClick}>
        <h2 className="card__title" id="saved-items" ref={itemHeading} tabIndex={-1}>
          Uložené položky
        </h2>
        {items.length === 0 ? (
          <p className="field__hint">Položky se uloží samy, když uložíš fakturu. V editoru je pak nabídne popis.</p>
        ) : (
          <ul className="saved__list">
            {items.map((item, index) => (
              <li key={item.description} className="saved__row">
                <div className="saved__text">
                  <strong>{item.description}</strong>
                  <span>
                    {centsToInput(item.unitPriceCents)} Kč / {item.unit || 'ks'}
                    {vatText(item)}
                  </span>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Smazat položku ${item.description}`}
                  title="Smazat"
                  onClick={() => {
                    markItem(index);
                    onDeleteItem(item);
                  }}
                >
                  <IconTrash />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
});
