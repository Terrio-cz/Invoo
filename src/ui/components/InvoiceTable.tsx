import type { ReactNode } from 'react';
import type { Invoice } from '../../domain/invoice';
import { toHash } from '../router';
import { YearlyTable } from './YearlyTable';

export interface InvoiceColumn<E> {
  label: string;
  className: string;
  num?: boolean;
  cell: (entry: E) => ReactNode;
}

interface InvoiceTableProps<E> {
  titleId: string;
  title: string;
  entries: E[];
  /** In the order of the table; the invoice number and the customer are the same in every summary. */
  columns: (InvoiceColumn<E> | 'number' | 'customer')[];
}

const NUMBER: InvoiceColumn<{ invoice: Invoice }> = {
  label: 'Faktura',
  className: 'yearly__number',
  cell: ({ invoice }) => (
    <>
      {invoice.creditOf ? 'Dobropis ' : null}
      <a href={toHash({ name: 'faktura', id: invoice.id })}>{invoice.number}</a>
    </>
  ),
};

const CUSTOMER: InvoiceColumn<{ invoice: Invoice }> = {
  label: 'Odběratel',
  className: 'yearly__customer',
  cell: ({ invoice }) => invoice.customer.name,
};

/** The invoices of a yearly summary, a row each. */
export function InvoiceTable<E extends { invoice: Invoice }>(props: InvoiceTableProps<E>) {
  const { titleId, title, entries } = props;
  const columns = props.columns.map((column) => {
    if (column === 'number') return NUMBER;
    return column === 'customer' ? CUSTOMER : column;
  });
  return (
    <YearlyTable titleId={titleId} title={title} columns={columns}>
      {entries.map((entry) => (
        <tr key={entry.invoice.id} role="row">
          {columns.map(({ label, className, num, cell }) => (
            <td key={label} role="cell" className={num ? `num ${className}` : className}>
              {cell(entry)}
            </td>
          ))}
        </tr>
      ))}
    </YearlyTable>
  );
}
