import { czechAccountToIban, formatIban } from '../../czech/czechIban';
import { buildSpayd } from '../../czech/spayd';
import { formatCzechDate } from '../../domain/dates';
import { formatDiscount } from '../../domain/discountInput';
import type { Invoice, Party } from '../../domain/invoice';
import { paymentResult } from '../../domain/invoicePayment';
import { filledItems, invoiceTotals, itemTotalCents } from '../../domain/invoiceTotals';
import { formatCzk, formatQuantity } from '../../domain/money';
import { vatLabel } from '../../domain/vatTreatment';
import { EXAMPLE_QR } from '../exampleQr';
import { paperPrices } from '../paperPrices';
import { qrMatrix } from '../qrMatrix';
import { BODY, sheetLook } from './sheetLook';

/**
 * The invoice drawn as a picture for the 3D sheet: the arrangement of InvoicePaper in the invoice's own template. It
 * is decoration only, so a detail may differ; what the customer gets is always InvoicePaper.
 */
const WIDTH = 794;
const HEIGHT = 1123;
const SCALE = 1.7;
const [LEFT, RIGHT] = [56, WIDTH - 56];
const LINE = '#d6d9d1';
const GHOST = '#e9ece6';
const FILL = '#f1f2ee';
const LABEL = `800 11.2px ${BODY}`;
const PLAIN = `400 13px ${BODY}`;
const BOLD = `800 13px ${BODY}`;
const STRONG = `800 15px ${BODY}`;
const SMALL = `400 12px ${BODY}`;
/** A sheet has one page; more items than this would push the payment off it. */
const MAX_ITEMS = 6;

export interface PrintOptions {
  stamp?: string | undefined;
  /** An example: its QR code holds a sentence instead of a payment, so nobody can pay it by mistake. */
  example?: boolean;
  /** The decoded logo of the invoice. */
  logo?: HTMLImageElement | null;
}

/** The fonts the picture needs; drawing before they are ready would fall back to another face. */
export const printFonts = () =>
  Promise.all(
    [`600 40px 'Baloo 2 Variable'`, `400 13px ${BODY}`, `800 13px ${BODY}`].map((font) =>
      document.fonts.load(font, 'Fč'),
    ),
  );

export function drawInvoice(
  canvas: HTMLCanvasElement,
  invoice: Invoice,
  { stamp, example, logo }: PrintOptions = {},
): void {
  canvas.width = Math.round(WIDTH * SCALE);
  canvas.height = Math.round(HEIGHT * SCALE);
  const c = canvas.getContext('2d');
  if (!c) return;
  const look = sheetLook(invoice.appearance);
  const { ink, muted } = look;
  const payer = invoice.supplier.vatPayer;
  c.scale(SCALE, SCALE);
  c.fillStyle = '#fff';
  c.fillRect(0, 0, WIDTH, HEIGHT);

  const text = (
    value: string,
    x: number,
    y: number,
    font: string,
    color = ink,
    align: CanvasTextAlign = 'left',
    max?: number,
  ) => {
    c.font = font;
    c.fillStyle = color;
    c.textAlign = align;
    let shown = value;
    if (max) while (shown.length > 1 && c.measureText(shown).width > max) shown = `${shown.slice(0, -2)}…`;
    c.fillText(shown, x, y);
  };
  const box = (x: number, y: number, w: number, h: number, r: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  };
  const frame = (x: number, y: number, w: number, h: number, r: number, color: string, width = 1) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.stroke();
  };
  const rule = (y: number, color = LINE, width = 1, from = LEFT) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(from, y);
    c.lineTo(RIGHT, y);
    c.stroke();
  };
  /** A blank still waiting for its text. */
  const ghost = (x: number, y: number, w: number, h = 13) => box(x, y - h + 2, w, h, h / 2, GHOST);

  let titleX = LEFT;
  if (logo && logo.naturalWidth > 0 && logo.naturalHeight > 0) {
    const fit = Math.min(1, 180 / logo.naturalWidth, 52 / logo.naturalHeight);
    const [w, h] = [logo.naturalWidth * fit, logo.naturalHeight * fit];
    c.filter = look.grayLogo ? 'grayscale(1)' : 'none';
    c.drawImage(logo, LEFT, 90 - h / 2, w, h);
    c.filter = 'none';
    titleX += w + 18;
  }
  c.letterSpacing = look.title.tracking;
  text(look.title.upper ? 'FAKTURA' : 'Faktura', titleX, 90, look.title.font);
  c.letterSpacing = '0px';
  text(payer ? 'Daňový doklad' : 'Neplátce DPH', titleX, 114, PLAIN, muted);
  text('Číslo dokladu', RIGHT, 68, LABEL, muted, 'right');
  text(invoice.number, RIGHT, 92, `800 19.5px ${BODY}`, ink, 'right', 300);

  // On the page the stamp has a row of its own and moves the rest down; without the eyes it is a little shorter.
  const row = stamp && !example ? (look.stamp.eyes ? 43 : 35) : 0;
  c.translate(0, row);

  /** Returns how many lines stand under the name. */
  const party = (x: number, title: string, p: Party, email = '') => {
    text(title, x, 160, LABEL, muted);
    const lines = [
      p.street,
      `${p.zip} ${p.city}`.trim(),
      p.ico ? `IČO ${p.ico}` : '',
      p.dic ? `DIČ ${p.dic}` : '',
      email,
    ];
    const written = lines.filter(Boolean);
    if (p.name.trim()) text(p.name, x, 180, STRONG, ink, 'left', 310);
    else ghost(x, 180, 190, 16);
    if (written.length > 0) written.forEach((line, i) => text(line, x, 201 + i * 19, PLAIN, ink, 'left', 310));
    else [150, 110].forEach((w, i) => ghost(x, 201 + i * 19, w, 10));
    return written.length;
  };
  const supplier = invoice.supplier.party;
  const lines = Math.max(
    party(LEFT, 'Dodavatel', payer ? supplier : { ...supplier, dic: '' }, invoice.supplier.email),
    party(410, 'Odběratel', invoice.customer),
  );
  // A fifth line needs room of its own: what stands under the parties moves down, as on the page.
  const below = Math.max(0, lines - 4) * 19;
  c.translate(0, below);

  if (look.meta === 'fill') box(LEFT, 280, RIGHT - LEFT, 66, 13, FILL);
  if (look.meta === 'rules') [280, 346].forEach((y) => rule(y, ink));
  const meta: [string, string][] = [
    ['Vystaveno', formatCzechDate(invoice.issueDate)],
    ...(payer ? [['DUZP', formatCzechDate(invoice.taxableSupplyDate)] as [string, string]] : []),
    ['Splatnost', formatCzechDate(invoice.dueDate)],
    ['Variabilní symbol', invoice.variableSymbol],
    ['Účet', invoice.supplier.bankAccount],
  ];
  const inset = look.meta === 'fill' ? 20 : 0;
  // The account is the last and by far the longest value: its cell gets half as much again.
  const step = (RIGHT - LEFT - 2 * inset) / (meta.length + 0.5);
  meta.forEach(([label, value], i) => {
    const x = LEFT + inset + i * step;
    const width = i === meta.length - 1 ? step * 1.5 : step;
    text(label, x, 305, LABEL, muted);
    if (value) text(value, x, 326, BOLD, ink, 'left', width - 4);
    else ghost(x, 326, step - 40, 11);
  });

  const items = filledItems(invoice.items).slice(0, MAX_ITEMS);
  const discounted = items.some((item) => item.discount);
  const prices = paperPrices(invoice);
  type Item = (typeof items)[number];
  // The columns of numbers, from the right edge: each is its title, width and value.
  const numbers: [string, number, (item: Item) => string][] = [
    [prices.lineTitle, 100, (item) => formatCzk(itemTotalCents(item))],
    ...(discounted
      ? [
          [
            prices.discountTitle,
            80,
            (item: Item) => (item.discount ? formatDiscount(item.discount) : ''),
          ] as (typeof numbers)[number],
        ]
      : []),
    ...(payer ? [['DPH', 60, (item: Item) => vatLabel(item.vatRate)] as (typeof numbers)[number]] : []),
    [prices.unitTitle, 110, (item) => formatCzk(prices.unitPriceCents(item))],
    ['Množství', 80, (item) => `${formatQuantity(item.quantity)} ${item.unit}`.trim()],
  ];
  let right = RIGHT;
  const columns = numbers.map(([title, width, value]) => {
    const column = { title, width, value, x: right };
    right -= width;
    return column;
  });
  const nameWidth = right - LEFT - 8;
  text('Položka', LEFT, 382, LABEL, muted);
  columns.forEach(({ title, x }) => text(title, x, 382, LABEL, muted, 'right'));
  rule(393, look.template === 'klasik' ? ink : LINE);
  let y = 420;
  for (const item of items) {
    text(item.description || '…', LEFT, y, PLAIN, ink, 'left', nameWidth);
    columns.forEach(({ value, width, x }) => text(value(item), x, y, PLAIN, ink, 'right', width - 6));
    rule(y + 15);
    y += 40;
  }
  if (items.length === 0) {
    ghost(LEFT, y, 220);
    ghost(RIGHT - 90, y, 90);
    rule(y + 15);
    y += 40;
  }

  const totals = invoiceTotals(invoice);
  /** A line of the recap under the items, in up to three right-aligned columns. */
  const recap = (label: string, values: string[], font = PLAIN, color = ink) => {
    text(label, 380, y + 8, font, color, 'left', 180);
    values.forEach((value, i) => text(value, RIGHT - (values.length - 1 - i) * 110, y + 8, font, ink, 'right'));
    y += 20;
  };
  if (invoice.discount && totals.discount) {
    recap(prices.sumLabel, [formatCzk(totals.discount.beforeCents)]);
    const { kind } = invoice.discount;
    recap(kind === 'percent' ? `Sleva ${formatDiscount(invoice.discount)}` : 'Sleva', [
      formatCzk(0 - totals.discount.cents),
    ]);
  }
  if (payer) {
    recap('Sazba DPH', ['Základ', 'DPH'], LABEL, muted);
    totals.rates.forEach((rate) => recap(vatLabel(rate.rate), [formatCzk(rate.baseCents), formatCzk(rate.vatCents)]));
    const { reverseChargeCents } = totals;
    if (reverseChargeCents !== undefined) recap('Daň odvede zákazník (PDP)', [formatCzk(reverseChargeCents), '']);
    const statesVat = reverseChargeCents === undefined || totals.rates.length > 0;
    recap('Celkem', [formatCzk(totals.baseCents), statesVat ? formatCzk(totals.vatCents) : ''], BOLD);
  }

  y += 8;
  if (look.sum === 'fill') box(LEFT, y, RIGHT - LEFT, 58, 13, look.accent);
  if (look.sum === 'rules') [y, y + 58].forEach((line) => rule(line, look.accent, 2));
  if (look.sum === 'rule-top') rule(y, look.accent, 3);
  const pad = look.sum === 'fill' ? 22 : 0;
  text('Celkem k úhradě', LEFT + pad, y + 34, BOLD, look.onAccent);
  text(formatCzk(totals.totalCents), RIGHT - pad, y + 38, look.amountFont, look.onAccent, 'right');
  y += 78;

  const payment = paymentResult(invoice);
  const side = 118;
  if (payment.request) {
    frame(LEFT, y, side + 24, side + 24, look.template === 'klasik' ? 0 : 11, look.qrBorder);
    const modules = qrMatrix(example ? EXAMPLE_QR : buildSpayd(payment.request));
    const cell = side / modules.length;
    c.fillStyle = ink;
    modules.forEach((line, moduleRow) =>
      line.forEach((dark, column) => {
        if (dark) c.fillRect(LEFT + 12 + column * cell, y + 12 + moduleRow * cell, cell + 0.3, cell + 0.3);
      }),
    );
    text('QR platba', LEFT + 168, y + 42, `800 14px ${BODY}`);
    text('Naskenuj v aplikaci své banky.', LEFT + 168, y + 64, PLAIN);
    text(`IBAN ${formatIban(payment.request.iban)}`, LEFT + 168, y + 86, SMALL, muted);
    const method = invoice.paymentMethod.trim();
    if (method) text(`Způsob úhrady: ${method}`, LEFT + 168, y + 108, PLAIN, ink, 'left', RIGHT - LEFT - 168);
    y += side + 40;
  } else {
    const account = invoice.supplier.bankAccount.trim();
    const iban = czechAccountToIban(account);
    text(invoice.paymentMethod.trim() || 'Platba převodem', LEFT, y + 22, `800 14px ${BODY}`, ink, 'left', 500);
    // As the page shows it on screen, a missing value included.
    const where = `Účet ${account || '…'}, variabilní symbol ${invoice.variableSymbol || '…'}`;
    text(where, LEFT, y + 44, PLAIN, ink, 'left', RIGHT - LEFT);
    let line = y + 44;
    if (iban) text(`IBAN ${formatIban(iban)}`, LEFT, (line += 22), SMALL, muted);
    if (payment.problem) text(payment.problem, LEFT, (line += 22), SMALL, muted, 'left', RIGHT - LEFT);
    y = line + 18;
  }
  if (invoice.note.trim()) text(invoice.note.trim(), LEFT, y + 6, PLAIN, ink, 'left', RIGHT - LEFT);

  c.translate(0, -row - below);
  rule(1050);
  text(invoice.supplier.registryNote, LEFT, 1072, SMALL, muted, 'left', 450);
  if (invoice.appearance.brandFooter) {
    const brand = 'Vystaveno v Invoo · invoo.cz';
    text(brand, RIGHT, 1072, SMALL, muted, 'right');
    // The page's small outlined eyes, looking up and to the right.
    if (look.template === 'invoo') {
      const right = RIGHT - c.measureText(brand).width - 13;
      for (const x of [right - 13, right]) {
        c.strokeStyle = '#111413';
        c.lineWidth = 1.3;
        c.beginPath();
        c.arc(x, 1068, 5.3, 0, 2 * Math.PI);
        c.stroke();
        c.fillStyle = '#111413';
        c.beginPath();
        c.arc(x + 1.1, 1067.3, 2.4, 0, 2 * Math.PI);
        c.fill();
      }
    }
  }

  if (!stamp) return;
  const { color, round, tilted, eyes } = look.stamp;
  // In a flight it sits exactly where the invoice on the page has its stamp, so the two can change places unseen.
  const big = row === 0;
  // Measured on the page's own stamp: narrower without the eyes, and its row sits higher.
  const [w, h, x, top] = big ? [300, 68, 566, y + below + 60] : eyes ? [216, 32.8, 616, 155] : [175, 34, 638, 147.5];
  c.save();
  c.translate(x, top);
  if (tilted) c.rotate(-0.1047);
  frame(-w / 2, -h / 2, w, h, round ? h / 2 : 3, color, big ? 4 : 1.4);
  if (eyes && !big) {
    c.lineWidth = 2.2;
    c.lineCap = 'round';
    for (const eye of [-97, -78]) {
      c.beginPath();
      c.moveTo(eye + 2.6, 3.4);
      c.quadraticCurveTo(eye + 8.9, -5.4, eye + 15.2, 3.4);
      c.stroke();
    }
  }
  if (big) text(stamp, 0, 11, `800 30px ${BODY}`, color, 'center', w - 30);
  else text(stamp, eyes ? 97 : 0, 4.6, BOLD, color, eyes ? 'right' : 'center', w - 24);
  c.restore();
}
