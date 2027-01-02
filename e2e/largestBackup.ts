import { crc32, deflateSync } from 'node:zlib';

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const frame = Buffer.alloc(8);
  frame.writeUInt32BE(data.length, 0);
  frame.writeUInt32BE(crc32(body), 4);
  return Buffer.concat([frame.subarray(0, 4), body, frame.subarray(4)]);
}

/** A grey 600×300 PNG: large enough that the paper shows the logo at its full allowed height. */
function logoDataUrl(): string {
  const [width, height] = [600, 300];
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 0, 0, 0, 0], 8);
  // Every row: filter byte 0, then grey pixels.
  const rows = Buffer.alloc((width + 1) * height, 128);
  for (let y = 0; y < height; y++) rows[y * (width + 1)] = 0;
  const png = Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

const party = { street: 'Vymyšlená 1', city: 'Praha', zip: '110 00' };
const note = 'Děkujeme za spolupráci a těšíme se na další společné zakázky. '.repeat(10).slice(0, 600);

/**
 * A version 3 backup with what the print CSS promises to fit on one page: 15 items, a long note, a logo, a footer.
 * With `discounts` a version 5 one, with 10 % off every item and 5 % off the invoice; with `reverseCharge` a
 * version 6 one, whose items take turns in the three rates and the reverse charge. With `pricesWithVat` a version 8
 * one, whose prices include VAT and whose item discounts are the same amounts in Kč, which has the longest titles.
 */
export function largestBackup(
  template: 'invoo' | 'klasik' | 'minimal',
  {
    paidAt = null,
    customer,
    discounts = false,
    reverseCharge = false,
    pricesWithVat = false,
  }: {
    paidAt?: string | null;
    customer?: { name: string; street: string };
    discounts?: boolean;
    reverseCharge?: boolean;
    pricesWithVat?: boolean;
  } = {},
) {
  // 10 % of the 2 000,00 of a line.
  const itemDiscount = pricesWithVat ? { kind: 'amount', cents: 20_000 } : { kind: 'percent', basisPoints: 1_000 };
  const treatments = reverseCharge ? [21, 12, 0, 'reverseCharge'] : [21, 12, 0];
  const invoice = {
    id: '2026-09-001',
    number: '2026-09-001',
    issueDate: '2026-09-02',
    dueDate: '2026-09-16',
    taxableSupplyDate: '2026-09-02',
    variableSymbol: '202609001',
    supplier: {
      party: { ...party, name: 'Ukázka s.r.o.', ico: '90000005', dic: 'CZ90000005' },
      vatPayer: true,
      email: 'fakturace@example.com',
      registryNote: 'Zapsáno v obchodním rejstříku (smyšlený záznam).',
      bankAccount: '19-2000145399/0800',
    },
    appearance: { template, accent: null, logoId: 'logo-1', brandFooter: true },
    customer: { ...party, name: 'Odběratel Test a.s.', ico: '90000005', dic: 'CZ90000005', ...customer },
    items: Array.from({ length: 15 }, (_, i) => ({
      id: `item-${i + 1}`,
      description: `Položka číslo ${i + 1}`,
      quantity: '2',
      unit: 'ks',
      unitPriceCents: 100_000,
      vatRate: treatments[i % treatments.length],
      ...(discounts ? { discount: itemDiscount } : {}),
    })),
    ...(discounts ? { discount: { kind: 'percent', basisPoints: 500 } } : {}),
    ...(pricesWithVat ? { pricesWithVat: true } : {}),
    note,
    paymentMethod: 'Převodem',
    showQr: true,
    paid: paidAt !== null,
    paidAt,
    savedAt: '2026-09-02T08:00:00.000Z',
  };
  const data = {
    version: pricesWithVat ? 8 : reverseCharge ? 6 : discounts ? 5 : 3,
    supplier: null,
    invoices: [invoice],
    customers: [],
    items: [],
    logos: [{ id: 'logo-1', dataUrl: logoDataUrl() }],
    lastBackupAt: null,
  };
  return { name: 'zaloha.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) };
}
