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
import { paperPrices } from '../paperPrices';
import { CreditMeta, CreditSettlement } from './CreditPaperParts';
import { Eyes } from './Eyes';
import { QrCode } from './QrCode';
import './discount.css';
import './invoicePaper.css';

/** A hint for a missing value: on screen only, a printed invoice never carries it. */
function Placeholder({ text }: { text: string }) {
  return <span className="screen-only">{text}</span>;
}

/** A header cell; without its value the label stays off the printed invoice too. */
function MetaCell({ label, value, missing = '…' }: { label: string; value: string; missing?: string }) {
  return (
    <div className={value ? undefined : 'screen-only'}>
      <span>{label}</span>
      <strong>{value || <Placeholder text={missing} />}</strong>
    </div>
  );
}

interface InvoicePaperProps {
  invoice: Invoice;
  /** The data URL of the logo the invoice names (see logoUrl), null for none. */
  logo: string | null;
  /** What the QR code holds instead of the payment, for an example nobody must be able to pay. */
  qrText?: string;
}

/**
 * The A4 invoice: live preview in the editor, Settings, the detail page and print (see @media print in app.css).
 * It reads only the invoice with its own supplier snapshot and look, never the current profile. Every template
 * prints the same data; only the CSS of `data-template` differs. A credit note is the same paper with its quantities
 * and line amounts taken back, and with no payment asked of anybody.
 */
export function InvoicePaper({ invoice, logo, qrText }: InvoicePaperProps) {
  const { supplier, customer } = invoice;
  const look = paperAppearance(invoice.appearance);
  // The Invoo eyes belong to the Invoo template only.
  const eyes = look.template === 'invoo';
  const payer = supplier.vatPayer;
  const credit = invoice.creditOf;
  const title = credit ? 'Dobropis' : 'Faktura';
  // A credit note stores the quantities and lines of what it takes back as positive; the paper shows them negative.
  const signed = (cents: number) => (credit ? 0 - cents : cents);
  const quantityOf = (quantity: string) => {
    const text = formatQuantity(quantity);
    return credit && /[1-9]/.test(text) ? `-${text}` : text;
  };
  const totals = invoiceTotals(invoice);
  const { reverseChargeCents } = totals;
  // Under the reverse charge alone no VAT amount is stated (§ 29(3)(e)), not even a zero one.
  const statesVat = reverseChargeCents === undefined || totals.rates.length > 0;
  const payment = credit ? null : paymentResult(invoice);
  const iban = czechAccountToIban(supplier.bankAccount);
  // A missing value takes its label off the printed invoice with it; the screen keeps both.
  const account = supplier.bankAccount.trim();
  const symbol = invoice.variableSymbol;
  const method = invoice.paymentMethod.trim();
  const number = invoice.number.trim();
  const note = invoice.note.trim();
  const supplierIco = supplier.party.ico.trim();
  const supplierDic = supplier.party.dic.trim();
  const customerIco = customer.ico.trim();
  const customerDic = customer.dic.trim();
  const items = filledItems(invoice.items);
  const hasItemDiscount = items.some((item) => item.discount);
  const prices = paperPrices(invoice);
  const hasSupplier = supplier.party.name.trim() !== '';
  const hasCustomer = customer.name.trim() !== '';
  const zipCity = (zip: string, city: string) => `${zip} ${city}`.trim();

  return (
    <div className="paper-wrap">
      <article
        className="paper"
        data-template={look.template}
        style={look.style}
        aria-label={`${title} ${invoice.number}`}
      >
        <header className="paper__head">
          <div className="paper__heading">
            {logo ? <img className="paper__logo" src={logo} alt="" /> : null}
            <div>
              <h2 className="paper__title">{title}</h2>
              <p className="paper__kind">
                {payer ? (credit ? 'Opravný daňový doklad' : 'Daňový doklad') : 'Neplátce DPH'}
              </p>
            </div>
          </div>
          <div className={number ? 'paper__number' : 'paper__number screen-only'}>
            <span>Číslo dokladu</span>
            <strong>{number || <Placeholder text="…" />}</strong>
          </div>
        </header>

        <section className="paper__parties">
          <div className={hasSupplier ? '' : 'is-empty'}>
            <h3>Dodavatel</h3>
            <strong>{hasSupplier ? supplier.party.name : <Placeholder text="Doplň své údaje v nastavení" />}</strong>
            {supplier.party.street ? <span>{supplier.party.street}</span> : null}
            {zipCity(supplier.party.zip, supplier.party.city) ? (
              <span>{zipCity(supplier.party.zip, supplier.party.city)}</span>
            ) : null}
            {supplierIco ? <span>IČO {supplierIco}</span> : null}
            {payer && supplierDic ? <span>DIČ {supplierDic}</span> : null}
            {supplier.email ? <span>{supplier.email}</span> : null}
          </div>
          <div className={hasCustomer ? '' : 'is-empty'}>
            <h3>Odběratel</h3>
            <strong>{hasCustomer ? customer.name : <Placeholder text="Název odběratele" />}</strong>
            <span>{customer.street || (hasCustomer ? '' : <Placeholder text="Ulice a číslo" />)}</span>
            <span>
              {zipCity(customer.zip, customer.city) || (hasCustomer ? '' : <Placeholder text="PSČ a město" />)}
            </span>
            {customerIco ? <span>IČO {customerIco}</span> : null}
            {customerDic ? <span>DIČ {customerDic}</span> : null}
          </div>
        </section>

        {credit ? (
          <CreditMeta invoice={invoice} credit={credit} />
        ) : (
          <section className={`paper__meta${payer ? ' paper__meta--payer' : ''}`}>
            <MetaCell label="Vystaveno" value={formatCzechDate(invoice.issueDate)} />
            {payer ? <MetaCell label="DUZP" value={formatCzechDate(invoice.taxableSupplyDate)} /> : null}
            <MetaCell label="Splatnost" value={formatCzechDate(invoice.dueDate)} />
            <MetaCell label="Variabilní symbol" value={symbol} />
            <MetaCell label="Účet" value={account} missing="doplň v nastavení" />
          </section>
        )}

        <table className="paper__items">
          <thead>
            <tr>
              <th>Položka</th>
              <th className="num">Množství</th>
              <th className="num">{prices.unitTitle}</th>
              {payer ? <th className="num">DPH</th> : null}
              {hasItemDiscount ? <th className="num">{prices.discountTitle}</th> : null}
              <th className="num">{prices.lineTitle}</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr className="is-empty screen-only">
                <td colSpan={payer ? 5 : 4}>
                  {credit ? 'Tady se objeví, co vracíš.' : 'Tady se objeví položky faktury.'}
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id}>
                  <td>{item.description.trim() || <Placeholder text="Položka bez názvu" />}</td>
                  <td className="num">
                    {quantityOf(item.quantity)}
                    {/* No unit, no space: before an empty box it would keep the quantity off the column edge. */}
                    {item.unit.trim() ? (
                      <>
                        {' '}
                        <span className="paper__unit">{item.unit.trim()}</span>
                      </>
                    ) : null}
                  </td>
                  <td className="num">{formatCzk(prices.unitPriceCents(item))}</td>
                  {payer ? <td className="num">{vatLabel(item.vatRate)}</td> : null}
                  {hasItemDiscount ? (
                    <td className="num">{item.discount ? formatDiscount(item.discount) : null}</td>
                  ) : null}
                  <td className="num">{formatCzk(signed(itemTotalCents(item)))}</td>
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
                  <span>{prices.sumLabel}</span>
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
              <span>{credit ? 'Celkem' : 'Celkem k úhradě'}</span>
              <strong>{formatCzk(totals.totalCents)}</strong>
            </div>
          </section>

          <section className="paper__pay">
            {credit ? (
              <CreditSettlement credit={credit} totalCents={totals.totalCents} />
            ) : payment?.request ? (
              <div className="paper__qr">
                <QrCode text={qrText ?? buildSpayd(payment.request)} />
                <div>
                  <strong>QR platba</strong>
                  <span>Naskenuj v aplikaci své banky.</span>
                  <span className="paper__iban">IBAN {formatIban(payment.request.iban)}</span>
                  {method ? <span>Způsob úhrady: {method}</span> : null}
                </div>
              </div>
            ) : (
              <div className="paper__qr paper__qr--off">
                <div>
                  <strong>{method || 'Platba převodem'}</strong>
                  <span className={account ? undefined : 'paper__vs-first'}>
                    <span className={account ? undefined : 'screen-only'}>Účet {account || '…'}</span>
                    <span className={account && symbol ? undefined : 'screen-only'}>, </span>
                    <span className={symbol ? undefined : 'screen-only'}>variabilní symbol {symbol || '…'}</span>
                  </span>
                  {iban ? <span className="paper__iban">IBAN {formatIban(iban)}</span> : null}
                  {payment?.problem ? <span className="paper__qr-why">{payment.problem}</span> : null}
                </div>
              </div>
            )}
            {note ? <p className="paper__note">{note}</p> : null}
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

        {/* A credit note that only lowers the payment is "paid" with its invoice; no money of its own went anywhere. */}
        {invoice.paid && (!credit || credit.refund) ? (
          <div className="paper__stamp">
            {eyes ? <Eyes size={14} mood="happy" variant="outline" /> : null}
            {credit ? 'Vráceno' : 'Zaplaceno'}
            {invoice.paidAt ? ` ${formatCzechDate(invoice.paidAt)}` : ''}
          </div>
        ) : null}
      </article>
    </div>
  );
}
