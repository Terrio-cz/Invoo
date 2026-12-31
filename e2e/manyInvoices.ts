// Invented companies and numbers only. 90000005 passes the IČO check, 19-2000145399/0800 passes mod 11.

const party = { street: 'Vymyšlená 1', city: 'Praha', zip: '110 00' };

/** A backup with numbers 2026-09-001 up to `count`; the first `alfa` of them go to "Alfa", the rest to "Beta". */
export function manyInvoices(count: number, alfa: number) {
  const invoices = Array.from({ length: count }, (_, i) => {
    const sequence = String(i + 1).padStart(3, '0');
    return {
      id: `2026-09-${sequence}`,
      number: `2026-09-${sequence}`,
      issueDate: '2026-09-02',
      dueDate: '2026-09-16',
      taxableSupplyDate: '2026-09-02',
      variableSymbol: `202609${sequence}`,
      supplier: {
        party: { ...party, name: 'Ukázka s.r.o.', ico: '90000005', dic: '' },
        vatPayer: false,
        email: '',
        registryNote: '',
        bankAccount: '19-2000145399/0800',
      },
      appearance: { template: 'invoo', accent: null, logoId: null, brandFooter: true },
      customer: { ...party, name: `${i < alfa ? 'Alfa' : 'Beta'} Test a.s.`, ico: '90000005', dic: '' },
      items: [{ id: 'item-1', description: 'Práce', quantity: '1', unit: 'ks', unitPriceCents: 100_000, vatRate: 0 }],
      note: '',
      paymentMethod: 'Převodem',
      showQr: true,
      paid: false,
      paidAt: null,
      savedAt: '2026-09-02T08:00:00.000Z',
    };
  });
  const data = {
    version: 6,
    supplier: null,
    invoices,
    customers: [],
    items: [],
    logos: [],
    lastBackupAt: null,
  };
  return { name: 'zaloha.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) };
}
