import { czechAccountToIban, formatIban } from '../../czech/czechIban';
import { buildSpayd } from '../../czech/spayd';
import { formatCzechDate } from '../../domain/dates';
import { formatDiscount } from '../../domain/discountInput';
import type { Invoice } from '../../domain/invoice';
import { paymentResult } from '../../domain/invoicePayment';
import { filledItems, invoiceTotals, itemTotalCents } from '../../domain/invoiceTotals';
import { formatCzk, formatQuantity } from '../../domain/money';
import { vatLabel } from '../../domain/vatTreatment';
import { paperAppearance } from '../paperAppearance';
import { Eyes } from './Eyes';
import { QrCode } from './QrCode';
import './discount.css';
import './invoicePaper.css';

/** A hint for a missing value: on screen only, a printed invoice never carries it. */
function Placeholder({ text }: { text: string }) {
  return <span className="screen-only">{text}</span>;
}

interface InvoicePaperProps {
  invoice: Invoice;
  /** The data URL of the logo the invoice names (see logoUrl), null for none. */
  logo: string | null;
}

/**
 * The A4 invoice: live preview in the editor, Settings, the detail page and print (see @media print in app.css).
 * It reads only the invoice with its own supplier snapshot and look, never the current profile. Every template
 * prints the same data; only the CSS of `data-template` differs.
 */
export function InvoicePaper({ invoice, logo }: InvoicePaperProps) {
  const { supplier, customer } = invoice;
  const look = paperAppearance(invoice.appearance);
  // The Invoo eyes belong to the Invoo template only.
  const eyes = look.template === 'invoo';
  const payer = supplier.vatPayer;
  const totals = invoiceTotals(invoice);
  const { reverseChargeCents } = totals;
  // Under the reverse charge alone no VAT amount is stated (§ 29(3)(e)), not even a zero one.
  const statesVat = reverseChargeCents === undefined || totals.rates.length > 0;
  const payment = paymentResult(invoice);
  const iban = czechAccountToIban(supplier.bankAccount);
  // A missing value takes its label off the printed invoice with it; the screen keeps both.
  const account = supplier.bankAccount.trim();
  const symbol = invoice.variableSymbol;
  const items = filledItems(invoice.items);
  const hasItemDiscount = items.some((item) => item.discount);
  const hasCustomer = customer.name.trim() !== '';
  const zipCity = (zip: string, city: string) => `${zip} ${city}`.trim();

  return (
    <div className="paper-wrap">
      <article
        className="paper"
        data-template={look.template}
        style={look.style}
        aria-label={`Faktura ${invoice.number}`}
      >
        <header className="paper__head">
          <div className="paper__heading">
            {logo ? <img className="paper__logo" src={logo} alt="" /> : null}
            <div>
              <h2 className="paper__title">Faktura</h2>
              <p className="paper__kind">{payer ? 'Daňový doklad' : 'Neplátce DPH'}</p>
            </div>
          </div>
          <div className="paper__number">
            <span>Číslo dokladu</span>
            <strong>{invoice.number || <Placeholder text="…" />}</strong>
          </div>
        </header>

        <section className="paper__parties">
          <div className={supplier.party.name ? '' : 'is-empty'}>
            <h3>Dodavatel</h3>
            <strong>{supplier.party.name || <Placeholder text="Doplň své údaje v nastavení" />}</strong>
            {supplier.party.street ? <span>{supplier.party.street}</span> : null}
            {zipCity(supplier.party.zip, supplier.party.city) ? (
              <span>{zipCity(supplier.party.zip, supplier.party.city)}</span>
            ) : null}
            {supplier.party.ico ? <span>IČO {supplier.party.ico}</span> : null}
            {payer && supplier.party.dic ? <span>DIČ {supplier.party.dic}</span> : null}
            {supplier.email ? <span>{supplier.email}</span> : null}
          </div>
          <div className={hasCustomer ? '' : 'is-empty'}>
            <h3>Odběratel</h3>
            <strong>{hasCustomer ? customer.name : <Placeholder text="Název odběratele" />}</strong>
            <span>{customer.street || (hasCustomer ? '' : <Placeholder text="Ulice a číslo" />)}</span>
            <span>
              {zipCity(customer.zip, customer.city) || (hasCustomer ? '' : <Placeholder text="PSČ a město" />)}
            </span>
            {customer.ico ? <span>IČO {customer.ico}</span> : null}
            {customer.dic ? <span>DIČ {customer.dic}</span> : null}
          </div>
        </section>

        <section className={`paper__meta${payer ? ' paper__meta--payer' : ''}`}>
          <div>
            <span>Vystaveno</span>
            <strong>{formatCzechDate(invoice.issueDate)}</strong>
          </div>
          {payer ? (
            <div>
              <span>DUZP</span>
              <strong>{formatCzechDate(invoice.taxableSupplyDate)}</strong>
            </div>
          ) : null}
          <div>
            <span>Splatnost</span>
            <strong>{formatCzechDate(invoice.dueDate)}</strong>
          </div>
          <div className={symbol ? undefined : 'screen-only'}>
            <span>Variabilní symbol</span>
            <strong>{symbol || <Placeholder text="…" />}</strong>
          </div>
          <div className={account ? undefined : 'screen-only'}>
            <span>Účet</span>
            <strong>{account || <Placeholder text="doplň v nastavení" />}</strong>
          </div>
        </section>

        <table className="paper__items">
          <thead>
            <tr>
              <th>Položka</th>
              <th className="num">Množství</th>
              <th className="num">{payer ? 'Cena bez DPH' : 'Cena za j.'}</th>
              {payer ? <th className="num">DPH</th> : null}
              {hasItemDiscount ? <th className="num">Sleva</th> : null}
              <th className="num">{payer ? 'Základ' : 'Celkem'}</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr className="is-empty screen-only">
                <td colSpan={payer ? 5 : 4}>Tady se objeví položky faktury.</td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id}>
                  <td>{item.description || <Placeholder text="Položka bez názvu" />}</td>
                  <td className="num">
                    {formatQuantity(item.quantity)} {item.unit}
                  </td>
                  <td className="num">{formatCzk(item.unitPriceCents)}</td>
                  {payer ? <td className="num">{vatLabel(item.vatRate)}</td> : null}
                  {hasItemDiscount ? (
                    <td className="num">{item.discount ? formatDiscount(item.discount) : null}</td>
                  ) : null}
                  <td className="num">{formatCzk(itemTotalCents(item))}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Totals, payment and footer stay together when a long invoice continues on another page. */}
        <div className="paper__end">
          <section className="paper__totals">
            {invoice.discount && totals.discount ? (
              <div className="paper__discount">
                <div>
                  <span>{payer ? 'Součet položek bez DPH' : 'Součet položek'}</span>
                  <strong>{formatCzk(totals.discount.beforeCents)}</strong>
                </div>
                <div>
                  <span>
                    {invoice.discount.kind === 'percent' ? `Sleva ${formatDiscount(invoice.discount)}` : 'Sleva'}
                  </span>
                  {/* 0 - x, not -x: a zero discount would print as "-0,00". */}
                  <strong>{formatCzk(0 - totals.discount.cents)}</strong>
                </div>
              </div>
            ) : null}
            {payer ? (
              <table className="paper__vat">
                <thead>
                  <tr>
                    <th>Sazba DPH</th>
                    <th className="num">Základ</th>
                    <th className="num">DPH</th>
                  </tr>
                </thead>
                <tbody>
                  {totals.rates.map((rate) => (
                    <tr key={rate.rate}>
                      <td>{vatLabel(rate.rate)}</td>
                      <td className="num">{formatCzk(rate.baseCents)}</td>
                      <td className="num">{formatCzk(rate.vatCents)}</td>
                    </tr>
                  ))}
                  {reverseChargeCents !== undefined ? (
                    <tr>
                      <td>Daň odvede zákazník (PDP)</td>
                      <td className="num">{formatCzk(reverseChargeCents)}</td>
                      <td className="num" />
                    </tr>
                  ) : null}
                </tbody>
                <tfoot>
                  <tr>
                    <th>Celkem</th>
                    <td className="num">{formatCzk(totals.baseCents)}</td>
                    <td className="num">{statesVat ? formatCzk(totals.vatCents) : null}</td>
                  </tr>
                </tfoot>
              </table>
            ) : null}
            <div className="paper__sum">
              <span>Celkem k úhradě</span>
              <strong>{formatCzk(totals.totalCents)}</strong>
            </div>
          </section>

          <section className="paper__pay">
            {payment.request ? (
              <div className="paper__qr">
                <QrCode text={buildSpayd(payment.request)} />
                <div>
                  <strong>QR platba</strong>
                  <span>Naskenuj v aplikaci své banky.</span>
                  <span className="paper__iban">IBAN {formatIban(payment.request.iban)}</span>
                  {invoice.paymentMethod ? <span>Způsob úhrady: {invoice.paymentMethod}</span> : null}
                </div>
              </div>
            ) : (
              <div className="paper__qr paper__qr--off">
                <div>
                  <strong>{invoice.paymentMethod || 'Platba převodem'}</strong>
                  <span className={account ? undefined : 'paper__vs-first'}>
                    <span className={account ? undefined : 'screen-only'}>Účet {account || '…'}</span>
                    <span className={account && symbol ? undefined : 'screen-only'}>, </span>
                    <span className={symbol ? undefined : 'screen-only'}>variabilní symbol {symbol || '…'}</span>
                  </span>
                  {iban ? <span className="paper__iban">IBAN {formatIban(iban)}</span> : null}
                  {payment.problem ? <span className="paper__qr-why">{payment.problem}</span> : null}
                </div>
              </div>
            )}
            {invoice.note ? <p className="paper__note">{invoice.note}</p> : null}
          </section>

          <footer className="paper__foot">
            <span>{supplier.registryNote}</span>
            {invoice.appearance.brandFooter ? (
              <span className="paper__brand">
                {eyes ? <Eyes size={9} variant="outline" mood="watch" /> : null}
                Vystaveno v Invoo · invoo.cz
              </span>
            ) : null}
          </footer>
        </div>

        {invoice.paid ? (
          <div className="paper__stamp">
            {eyes ? <Eyes size={14} mood="happy" variant="outline" /> : null}
            {invoice.paidAt ? `Zaplaceno ${formatCzechDate(invoice.paidAt)}` : 'Zaplaceno'}
          </div>
        ) : null}
      </article>
    </div>
  );
}
