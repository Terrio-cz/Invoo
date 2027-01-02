import { describe, expect, it } from 'vitest';
import { defaultAppearance } from '../domain/invoiceAppearance';
import { logoUrl, TOO_MANY_LOGOS } from '../domain/logos';
import { ID_TAKEN, MARK_GONE } from '../domain/records';
import { creditRequest, type CreditRequest } from '../domain/creditNote';
import { incomeSummary } from '../domain/incomeSummary';
import { emptyParty, type Invoice, type Party } from '../domain/invoice';
import { createBlankInvoice } from '../domain/newInvoice';
import { fullLogoData, printedLogos } from '../test/fullLogoData';
import {
  FIXTURE_LOGO,
  fixtureCredit,
  fixtureInvoice,
  fixtureItem,
  fixtureLogo,
  fixtureProfile,
} from '../test/invoiceFixture';
import { emptyAppData, type AppData } from './appData';
import { parseAppData } from './appDataSchema';
import { appReducer, applyAppAction, INVOICE_GONE, type AppAction } from './appReducer';

const saved = (): AppData =>
  appReducer(emptyAppData(), {
    type: 'invoice/save',
    invoice: fixtureInvoice(),
    now: '2026-09-02T10:00:00Z',
    create: true,
  });

describe('appReducer', () => {
  it('saves, marks paid and deletes an invoice', () => {
    let data = saved();
    expect(data.invoices).toHaveLength(1);
    data = appReducer(data, { type: 'invoice/setPaid', id: '2026-09-001', paidAt: '2026-09-10' });
    expect(data.invoices[0]?.paid).toBe(true);
    data = appReducer(data, { type: 'invoice/delete', id: '2026-09-001' });
    expect(data.invoices).toEqual([]);
  });

  it('leaves the data as is when a save is rejected, and says why', () => {
    const data = saved();
    const duplicate = { ...fixtureInvoice(), id: 'other' };
    for (const create of [true, false]) {
      const action: AppAction = { type: 'invoice/save', invoice: duplicate, now: 'b', create };
      expect(appReducer(data, action)).toBe(data);
      expect(applyAppAction(data, action)).toEqual({ data, problem: 'Faktura s číslem 2026-09-001 už existuje.' });
    }
  });

  it('saves an edited invoice in place of its older version, and never a new one in place of another', () => {
    const data = saved();
    const edited = { ...fixtureInvoice(), note: 'Děkujeme.' };
    const asEdit = applyAppAction(data, { type: 'invoice/save', invoice: edited, now: 'b', create: false });
    expect(asEdit.problem).toBeNull();
    expect(asEdit.data.invoices.map((i) => i.note)).toEqual(['Děkujeme.']);

    // A new invoice with the id and number of a saved one: two tabs were offered the same next number.
    const asNew = applyAppAction(data, { type: 'invoice/save', invoice: edited, now: 'b', create: true });
    expect(asNew).toEqual({ data, problem: 'Faktura s číslem 2026-09-001 už existuje.' });
    // The same id under another number is still another invoice.
    const renumbered = { ...edited, number: '2026-09-002' };
    expect(applyAppAction(data, { type: 'invoice/save', invoice: renumbered, now: 'b', create: true })).toEqual({
      data,
      problem: ID_TAKEN,
    });
    expect(
      applyAppAction(data, { type: 'invoice/save', invoice: renumbered, now: 'b', create: false }).data.invoices,
    ).toHaveLength(1);
  });

  it('leaves the data as is for an invoice that is no longer there', () => {
    const data = saved();
    const gone = { data, problem: INVOICE_GONE };
    expect(applyAppAction(data, { type: 'invoice/setPaid', id: 'smazana', paidAt: '2026-09-10' })).toEqual(gone);
    expect(applyAppAction(data, { type: 'invoice/setSent', id: 'smazana', sentAt: '2026-09-03' })).toEqual(gone);
    expect(applyAppAction(data, { type: 'invoice/setReminded', id: 'smazana', remindedAt: '2026-09-20' })).toEqual(
      gone,
    );
    expect(applyAppAction(data, { type: 'invoice/delete', id: 'smazana' })).toEqual(gone);
    const correction = {
      type: 'invoice/correctMarkDate',
      mark: 'paid',
      date: '2026-09-01',
      today: '2026-09-02',
    } as const;
    expect(applyAppAction(data, { ...correction, id: 'smazana' })).toEqual(gone);
  });

  it.each([
    ['sent', 'sentAt'],
    ['reminded', 'remindedAt'],
    ['paid', 'paidAt'],
  ] as const)('does not bring back the %s mark removed meanwhile', (mark, field) => {
    const data = saved();
    const action = { type: 'invoice/correctMarkDate', id: '2026-09-001', mark, date: '2026-09-01' } as const;
    expect(applyAppAction(data, { ...action, today: '2026-09-02' })).toEqual({ data, problem: MARK_GONE });
    expect(data.invoices[0]?.[field]).toBeNull();
  });

  it('keeps the stored date when a correction is refused', () => {
    const data = appReducer(saved(), { type: 'invoice/setSent', id: '2026-09-001', sentAt: '2026-09-02' });
    const action = { type: 'invoice/correctMarkDate', id: '2026-09-001', mark: 'sent', today: '2026-09-02' } as const;
    const applied = applyAppAction(data, { ...action, date: '2026-09-03' });
    expect(applied.data).toBe(data);
    expect(applied.problem).toBe('Datum nemůže být v budoucnosti.');
  });

  it('reports no problem for an action that is applied or has nothing to change', () => {
    const data = saved();
    expect(
      applyAppAction(data, { type: 'invoice/setPaid', id: '2026-09-001', paidAt: '2026-09-10' }).problem,
    ).toBeNull();
    expect(applyAppAction(data, { type: 'customer/delete', customer: fixtureInvoice().customer }).problem).toBeNull();
    expect(applyAppAction(data, { type: 'backup/exported', at: '2026-09-30' }).problem).toBeNull();
  });

  it('marks an invoice reminded without marking it sent', () => {
    const data = appReducer(saved(), { type: 'invoice/setReminded', id: '2026-09-001', remindedAt: '2026-09-20' });
    expect(data.invoices[0]).toMatchObject({ sentAt: null, remindedAt: '2026-09-20' });
  });

  it('saves the profile as a copy', () => {
    const profile = fixtureProfile();
    const data = appReducer(emptyAppData(), { type: 'supplier/save', supplier: profile, logo: null });
    profile.party.name = 'Changed';
    expect(data.supplier?.party.name).toBe('Ukázka s.r.o.');
  });

  it('never changes a saved invoice when the default look, accent, logo or footer change', () => {
    let data = appReducer(emptyAppData(), { type: 'supplier/save', supplier: fixtureProfile(), logo: FIXTURE_LOGO });
    const issued = createBlankInvoice(data, '2026-09-02', () => 'r1');
    data = appReducer(data, { type: 'invoice/save', invoice: issued, now: '2026-09-02T10:00:00Z', create: true });
    const before = structuredClone(data.invoices[0]!);
    expect(before.appearance).toEqual({ template: 'invoo', accent: null, logoId: 'logo-1', brandFooter: true });
    const changed = fixtureProfile({
      appearance: { template: 'klasik', accent: '#1d4ed8', logoId: null, brandFooter: false },
    });
    data = appReducer(data, { type: 'supplier/save', supplier: changed, logo: FIXTURE_LOGO.replace('YII=', 'YIA=') });
    data = appReducer(data, { type: 'supplier/save', supplier: changed, logo: null });
    expect(data.invoices[0]).toEqual(before);
    expect(logoUrl(data.logos, data.invoices[0]!.appearance.logoId)).toBe(FIXTURE_LOGO);
    expect(data.supplier?.appearance).toEqual({
      template: 'klasik',
      accent: '#1d4ed8',
      logoId: null,
      brandFooter: false,
    });
  });

  it('saves an invoice naming a logo that is no longer stored without it', () => {
    const invoice = fixtureInvoice({ appearance: { ...defaultAppearance(), logoId: 'logo-5' } });
    const data = appReducer(emptyAppData(), { type: 'invoice/save', invoice, now: 'a', create: true });
    expect(data.invoices[0]?.appearance.logoId).toBeNull();
  });

  it('drops a logo with the last invoice that prints it', () => {
    let data = appReducer(emptyAppData(), { type: 'supplier/save', supplier: fixtureProfile(), logo: FIXTURE_LOGO });
    data = appReducer(data, {
      type: 'invoice/save',
      invoice: createBlankInvoice(data, '2026-09-02', () => 'r1'),
      now: 'a',
      create: true,
    });
    data = appReducer(data, { type: 'supplier/save', supplier: fixtureProfile(), logo: null });
    expect(data.logos).toHaveLength(1);
    data = appReducer(data, { type: 'invoice/delete', id: data.invoices[0]!.id });
    expect(data.logos).toEqual([]);
  });

  it('leaves the data as is when a logo cannot be stored', () => {
    const data = saved();
    expect(
      appReducer(data, {
        type: 'supplier/save',
        supplier: fixtureProfile(),
        logo: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      }),
    ).toBe(data);
  });

  it('deletes a saved customer and catalog item', () => {
    let data = saved();
    data = appReducer(data, { type: 'customer/delete', customer: data.customers[0]! });
    data = appReducer(data, { type: 'catalog/delete', description: 'Vývoj' });
    expect(data.customers).toEqual([]);
    expect(data.items).toEqual([]);
  });

  it('imports customers next to the saved ones, which keep their details', () => {
    const data = saved();
    const known = data.customers[0]!;
    const fresh: Party = { ...emptyParty(), name: 'Ukázka s.r.o.', ico: '90000013' };
    const after = appReducer(data, {
      type: 'customers/import',
      added: [fresh, { ...known, city: 'Jinde' }],
      completed: [],
    });
    expect(after).toEqual({ ...data, customers: [known, fresh] });
  });

  it('fills in a saved customer but does not bring back one deleted since the preview', () => {
    const party = (name: string, city = ''): Party => ({ ...emptyParty(), name, city });
    const data = { ...emptyAppData(), customers: [party('Uložený')] };
    const completed = [party('Uložený', 'Brno'), party('Smazaný', 'Lhota')];
    const after = appReducer(data, { type: 'customers/import', added: [party('Nový')], completed });
    expect(after.customers).toEqual([party('Uložený', 'Brno'), party('Nový')]);
  });

  describe('with two customers older data holds under one name, each with an IČO that fails its check', () => {
    const party = (ico: string, city = ''): Party => ({ ...emptyParty(), name: 'Alfa', ico, city });
    const data = { ...emptyAppData(), customers: [party('12345678'), party('87654321')] };

    it('loads both', () => {
      expect(parseAppData(JSON.stringify(data)).customers).toEqual(data.customers);
    });

    it('deletes only the clicked one', () => {
      const after = appReducer(data, { type: 'customer/delete', customer: party('12345678') });
      expect(after.customers).toEqual([party('87654321')]);
    });

    it('does not fill in the other one with what a preview completed for the one deleted since', () => {
      const left = { ...data, customers: [party('87654321')] };
      const after = appReducer(left, { type: 'customers/import', added: [], completed: [party('12345678', 'Brno')] });
      expect(after.customers).toEqual([party('87654321')]);
    });
  });

  it('adds every customer a preview counted, without taking one for its namesake again', () => {
    const party = (ico: string): Party => ({ ...emptyParty(), name: 'Beta', ico });
    const after = appReducer(emptyAppData(), {
      type: 'customers/import',
      added: [party('12345678'), party('90000013')],
      completed: [],
    });
    expect(after.customers).toEqual([party('12345678'), party('90000013')]);
  });

  it('records the backup date and replaces everything on restore or reload', () => {
    const data = appReducer(saved(), { type: 'backup/exported', at: '2026-09-30' });
    expect(data.lastBackupAt).toBe('2026-09-30');
    const restored = { ...emptyAppData(), supplier: fixtureProfile() };
    expect(appReducer(data, { type: 'backup/restore', data: restored })).toBe(restored);
    expect(appReducer(data, { type: 'data/reload', data: restored })).toBe(restored);
  });
});

describe('a logo saved next to a restored high id', () => {
  it('stays loadable after the save', () => {
    const issued = fixtureInvoice({ appearance: { ...defaultAppearance(), logoId: 'logo-999999999' } });
    const restored = parseAppData(
      JSON.stringify({
        ...emptyAppData(),
        invoices: [issued],
        logos: [{ id: 'logo-999999999', dataUrl: FIXTURE_LOGO }],
      }),
    );
    const other = FIXTURE_LOGO.replace('YII=', 'YIA=');
    const saved = appReducer(restored, { type: 'supplier/save', supplier: fixtureProfile(), logo: other });
    expect(saved.supplier?.appearance.logoId).toBe('logo-1');
    expect(parseAppData(JSON.stringify(saved))).toEqual(saved);
  });
});

describe('logos the invoices print, with every logo slot taken', () => {
  const profileLogo = (data: AppData) => logoUrl(data.logos, data.supplier?.appearance.logoId ?? null);

  it('refuses one logo too many without changing anything', () => {
    const full = fullLogoData();
    const oneTooMany: AppAction = { type: 'supplier/save', supplier: fixtureProfile(), logo: fixtureLogo(21) };
    expect(appReducer(full, oneTooMany)).toBe(full);
    expect(applyAppAction(full, oneTooMany)).toEqual({ data: full, problem: TOO_MANY_LOGOS });
  });

  it('keeps every logo an invoice or the profile prints through saves, refusals and removals', () => {
    const full = fullLogoData();
    const printed = printedLogos(full);
    const blank = createBlankInvoice(full, '2026-09-02', () => 'r1');
    const actions: AppAction[] = [
      { type: 'supplier/save', supplier: fixtureProfile(), logo: fixtureLogo(21) },
      { type: 'supplier/save', supplier: fixtureProfile({ email: 'fakturace@ukazka.example' }), logo: fixtureLogo(3) },
      { type: 'supplier/save', supplier: fixtureProfile(), logo: fixtureLogo(22) },
      { type: 'invoice/save', invoice: { ...blank, id: 'new', number: '2026-09-050' }, now: 'a', create: true },
      {
        type: 'invoice/save',
        invoice: fixtureInvoice({
          id: 'gone',
          number: '2026-09-051',
          appearance: { ...defaultAppearance(), logoId: 'logo-77' },
        }),
        now: 'b',
        create: true,
      },
      { type: 'supplier/save', supplier: fixtureProfile(), logo: null },
      { type: 'supplier/save', supplier: fixtureProfile(), logo: fixtureLogo(23) },
      { type: 'invoice/setPaid', id: 'f7', paidAt: '2026-09-10' },
      { type: 'customer/delete', customer: fixtureInvoice().customer },
      { type: 'catalog/delete', description: 'Vývoj' },
      { type: 'backup/exported', at: '2026-09-30' },
    ];
    let data = full;
    for (const action of actions) {
      data = appReducer(data, action);
      expect(printedLogos(data), action.type).toMatchObject(printed);
      expect(Object.values(printedLogos(data)), action.type).not.toContain('missing');
      expect(data.supplier === null || data.supplier.appearance.logoId === null || profileLogo(data) !== null).toBe(
        true,
      );
      expect(parseAppData(JSON.stringify(data)), action.type).toEqual(data);
    }
    expect(data.logos).toHaveLength(20);
    expect(profileLogo(data)).toBeNull();
    expect(data.invoices).toHaveLength(22);
  });

  it('frees a slot only with the last invoice that prints its logo', () => {
    const full = fullLogoData();
    const without = appReducer(full, { type: 'invoice/delete', id: 'f5' });
    const others = printedLogos(full);
    delete others.f5;
    expect(printedLogos(without)).toEqual(others);
    expect(without.logos).toHaveLength(19);
    const saved = appReducer(without, { type: 'supplier/save', supplier: fixtureProfile(), logo: fixtureLogo(21) });
    expect(printedLogos(saved)).toEqual(others);
    expect(profileLogo(saved)).toBe(fixtureLogo(21));
  });
});

describe('credit notes', () => {
  const NOW = '2027-01-05T10:00:00Z';
  const ID = '2026-09-001';
  const CREDIT = 'd2027-001';
  const original = fixtureInvoice({ items: [fixtureItem('Práce', '1', 100_000)] });
  const stored = (invoice: Partial<Invoice> = {}): AppData => ({
    ...emptyAppData(),
    invoices: [{ ...original, ...invoice }],
  });
  const PART: CreditRequest['amounts'] = [{ treatment: 0, baseCents: 40_000 }];
  const issue = (data: AppData, amounts: CreditRequest['amounts'], expectedTotalCents: number): AppAction => ({
    type: 'creditNote/issue',
    request: {
      ...creditRequest(
        data.invoices.find(({ id }) => id === ID)!,
        data,
        '2027-01-05',
      ),
      amounts,
    },
    expectedTotalCents,
    now: NOW,
  });
  const credited = (invoice: Partial<Invoice> = {}) => {
    const data = stored(invoice);
    return appReducer(data, issue(data, PART, -40_000));
  };
  const PAID = { paid: true, paidAt: '2026-09-10' };
  const find = (data: AppData, id: string) => data.invoices.find((invoice) => invoice.id === id);

  it('are added to data that loads again, without touching saved customers and items', () => {
    const data = saved();
    const next = appReducer(data, issue(data, 'rest', -800_000));
    expect(next.invoices.map(({ number }) => number)).toEqual(['D2027-001', '2026-09-001']);
    expect([next.customers, next.items]).toEqual([data.customers, data.items]);
    expect(parseAppData(JSON.stringify(next))).toEqual(next);
  });

  it('are refused when another tab changed the invoice since the preview', () => {
    const action = issue(stored(), 'rest', -100_000);
    const changed = stored({ items: [fixtureItem('Práce', '1', 90_000)] });
    const applied = applyAppAction(changed, action);
    expect(applied.data).toBe(changed);
    expect(applied.problem).toBe('Faktura se mezitím změnila, zkontroluj dobropis znovu.');
  });

  it('are refused when another tab credited the same invoice first', () => {
    const data = stored();
    const action = issue(data, 'rest', -100_000);
    const first = appReducer(data, action);
    const applied = applyAppAction(first, action);
    expect(applied.data).toBe(first);
    expect(applied.problem).toBe('Na faktuře už nic nezbývá, dobropisy ji zrušily celou.');
  });

  it('can be issued under another number after another tab took the offered one', () => {
    const other = fixtureInvoice({ id: 'jina', number: 'jina' });
    const data: AppData = { ...emptyAppData(), invoices: [original, other] };
    const mine = creditRequest(original, data, '2027-01-05');
    const theirs = creditRequest(other, data, '2027-01-05');
    const taken = appReducer(data, {
      type: 'creditNote/issue',
      request: theirs,
      expectedTotalCents: -800_000,
      now: NOW,
    });
    const applied = applyAppAction(taken, {
      type: 'creditNote/issue',
      request: { ...mine, number: 'D2027-002' },
      expectedTotalCents: -100_000,
      now: NOW,
    });
    expect(applied.problem).toBeNull();
    expect(applied.data.invoices.map(({ number }) => number)).toContain('D2027-002');
  });

  it('never take the id another credit note refers to, which would make the stored data unreadable', () => {
    const missing = fixtureInvoice({ id: CREDIT, number: 'D-stara' });
    const orphan = fixtureCredit(missing, { id: 'sirotek', number: 'sirotek' });
    const data = parseAppData(JSON.stringify({ ...emptyAppData(), invoices: [original, orphan] }));
    const next = appReducer(data, issue(data, 'rest', -100_000));
    expect(next.invoices).toHaveLength(3);
    expect(parseAppData(JSON.stringify(next))).toEqual(next);
  });

  it('of the whole unpaid invoice leave nothing to mark paid until they are deleted', () => {
    const data = appReducer(stored(), issue(stored(), 'rest', -100_000));
    const pay: AppAction = { type: 'invoice/setPaid', id: ID, paidAt: '2027-01-05' };
    const refused = applyAppAction(data, pay);
    expect(refused.data).toBe(data);
    expect(refused.problem).toBe(
      'Faktura je celá zrušená dobropisem D2027-001, není co platit. Jestli zákazník přece zaplatil, smaž dobropis, ' +
        'označ fakturu jako zaplacenou a dobropis vystav znovu.',
    );
    const free = appReducer(data, { type: 'invoice/delete', id: CREDIT });
    expect(find(appReducer(free, pay), ID)?.paid).toBe(true);
  });

  it.each<[string, AppAction, string]>([
    [
      'an edit',
      { type: 'invoice/save', invoice: { ...original, note: 'Jinak' }, now: NOW, create: false },
      'Faktura má dobropis, proto ji nejde upravit. Nejdřív smaž dobropis D2027-001.',
    ],
    [
      'a delete',
      { type: 'invoice/delete', id: ID },
      'Faktura má dobropis, proto ji nejde smazat. Nejdřív smaž dobropis D2027-001.',
    ],
  ])('lock their invoice against %s until they are deleted', (_, action, problem) => {
    const data = credited();
    const refused = applyAppAction(data, action);
    expect(refused.data).toBe(data);
    expect(refused.problem).toBe(problem);
    const free = appReducer(data, { type: 'invoice/delete', id: CREDIT });
    expect(free.invoices).toHaveLength(1);
    expect(applyAppAction(free, action).problem).toBeNull();
  });

  it.each<[string, Partial<Invoice>]>([
    ['edited', {}],
    ['turned into an invoice', { creditOf: undefined }],
  ])('cannot be %s by a save', (_, change) => {
    const data = credited();
    const invoice = { ...find(data, CREDIT)!, ...change };
    const applied = applyAppAction(data, { type: 'invoice/save', invoice, now: NOW, create: false });
    expect(applied.data).toBe(data);
    expect(applied.problem).toBe('Vystavený dobropis nejde upravit. Smaž ho a vystav nový.');
  });

  it('of an unpaid invoice are settled with it, on every day it is given', () => {
    const paid = appReducer(credited(), { type: 'invoice/setPaid', id: ID, paidAt: '2027-01-05' });
    expect(incomeSummary(paid.invoices, '', 2027).counted.cents).toBe(60_000);
    const earlier = appReducer(paid, {
      type: 'invoice/correctMarkDate',
      id: ID,
      mark: 'paid',
      date: '2026-12-31',
      today: '2027-01-05',
    });
    expect(incomeSummary(earlier.invoices, '', 2026).counted.cents).toBe(60_000);
    expect(incomeSummary(earlier.invoices, '', 2027).counted.cents).toBe(0);
    const unpaid = appReducer(earlier, { type: 'invoice/setPaid', id: ID, paidAt: null });
    expect(find(unpaid, CREDIT)).toMatchObject({ paid: false, paidAt: null });
  });

  it('of a paid invoice have their own day the money went back', () => {
    const data = appReducer(credited(PAID), { type: 'invoice/setPaid', id: CREDIT, paidAt: '2027-01-10' });
    expect(incomeSummary(data.invoices, '', 2026).counted.cents).toBe(100_000);
    expect(incomeSummary(data.invoices, '', 2027).counted.cents).toBe(-40_000);
    const moved = appReducer(data, {
      type: 'invoice/correctMarkDate',
      id: ID,
      mark: 'paid',
      date: '2026-09-12',
      today: '2027-01-10',
    });
    expect(find(moved, CREDIT)?.paidAt).toBe('2027-01-10');
  });

  const FOLLOWS = 'Tenhle dobropis jen snižuje, kolik zbývá zaplatit. Zaplacení označ u faktury 2026-09-001.';

  it.each<[string, Partial<Invoice>, AppAction, string]>([
    [
      'marking the credit of an unpaid invoice paid by itself',
      {},
      { type: 'invoice/setPaid', id: CREDIT, paidAt: '2027-01-05' },
      FOLLOWS,
    ],
    [
      'moving the paid date of a credit that follows its invoice',
      {},
      { type: 'invoice/correctMarkDate', id: CREDIT, mark: 'paid', date: '2027-01-04', today: '2027-01-05' },
      FOLLOWS,
    ],
    [
      'marking an invoice unpaid while its money goes back',
      PAID,
      { type: 'invoice/setPaid', id: ID, paidAt: null },
      'Za tuhle fakturu vracíš peníze, proto musí zůstat zaplacená. Nejdřív smaž dobropis D2027-001, pak zaplacení zruš.',
    ],
    [
      'a reminder of a credit note',
      PAID,
      { type: 'invoice/setReminded', id: CREDIT, remindedAt: '2027-01-05' },
      'U dobropisu není co upomínat, zákazník podle něj nic neplatí.',
    ],
  ])('refuse %s', (_, invoice, action, problem) => {
    const data = credited(invoice);
    const applied = applyAppAction(data, action);
    expect(applied.data).toBe(data);
    expect(applied.problem).toBe(problem);
  });
});
