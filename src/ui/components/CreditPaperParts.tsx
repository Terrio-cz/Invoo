import { formatCzechDate } from '../../domain/dates';
import type { CreditOrigin, Invoice } from '../../domain/invoice';
import { formatCzk } from '../../domain/money';

/** What the header cells of a credit note say: its days, the invoice it corrects and why. */
export function CreditMeta({ invoice, credit }: { invoice: Invoice; credit: CreditOrigin }) {
  const cells = [
    ['Vystaveno', formatCzechDate(invoice.issueDate)],
    ...(invoice.supplier.vatPayer ? [['Datum opravy', formatCzechDate(invoice.taxableSupplyDate)]] : []),
    ['K faktuře', credit.number],
    ['Faktura ze dne', formatCzechDate(credit.issueDate)],
  ];
  return (
    <section className="paper__meta paper__meta--credit">
      {cells.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
      <div className="paper__reason">
        <span>Důvod opravy</span>
        <strong>{credit.reason}</strong>
      </div>
    </section>
  );
}

/** Where the money of a credit note goes, in place of a request to pay. `totalCents` is its negative total. */
export function CreditSettlement({ credit, totalCents }: { credit: CreditOrigin; totalCents: number }) {
  const amount = formatCzk(0 - totalCents);
  return (
    <p className="paper__settlement">
      {credit.refund
        ? `Částka ${amount} bude vrácena.`
        : `O ${amount} se snižuje částka k úhradě faktury ${credit.number}.`}
    </p>
  );
}
