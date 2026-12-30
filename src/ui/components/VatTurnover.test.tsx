import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../domain/invoice';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { fixtureInvoice, fixtureItem, fixtureProfile } from '../../test/invoiceFixture';
import { VatTurnover } from './VatTurnover';

function invoice(issueDate: string, cents: number): Invoice {
  return fixtureInvoice({ issueDate, items: [fixtureItem('Práce', '1', cents)] });
}

/** Text as read: the Czech number formats use non-breaking spaces. */
function render(invoices: Invoice[], profile: SupplierProfile = fixtureProfile()): string {
  return renderToStaticMarkup(<VatTurnover invoices={invoices} profile={profile} today="2026-12-30" />).replaceAll(
    '\u00a0',
    ' ',
  );
}

describe('VatTurnover', () => {
  it('shows nothing to a VAT payer', () => {
    expect(render([invoice('2026-09-02', 200_000_040)], fixtureProfile({ vatPayer: true }))).toBe('');
  });

  it('shows an excess of a few haléře to the haléř', () => {
    const html = render([invoice('2026-09-02', 200_000_040)]);
    expect(html).toContain('<strong>2 000 000,40 Kč</strong>');
    expect(html).toContain('překročil limit');
  });

  it.each([
    ['below', 100_000_000, 'Do limitu zbývá 1 000 000,00 Kč.'],
    [
      'near',
      160_000_000,
      'Obrat je blízko limitu, zbývá 400 000,00 Kč. Když ho do konce roku překročí, budeš od 1. ledna 2027 plátcem DPH. Nad 2 536 500 Kč se jím stáváš hned následující den.',
    ],
    [
      'exactly at the limit',
      200_000_000,
      'Obrat dosáhl limitu, ale zatím ho nepřekročil. Když ho do konce roku překročí, budeš od 1. ledna 2027 plátcem DPH.',
    ],
    [
      'over',
      210_000_000,
      'Podle faktur v Invoo obrat překročil limit 2 000 000 Kč. Plátcem DPH budeš od 1. ledna 2027, nebo už ode dne po překročení, když si o to včas požádáš. Přihlášku k registraci podej do 10 pracovních dnů od překročení. Nad 2 536 500 Kč se plátcem stáváš hned následující den.',
    ],
    [
      'over the immediate limit',
      260_000_000,
      'Podle faktur v Invoo obrat překročil 2 536 500 Kč. Plátcem DPH jsi ode dne po překročení. Přihlášku k registraci podej do 10 pracovních dnů od překročení.',
    ],
  ])('words the status of a year %s', (_, cents, text) => {
    expect(render([invoice('2026-09-02', cents)])).toContain(text);
  });

  it.each([
    [
      'over',
      210_000_000,
      'Podle faktur v Invoo obrat za rok 2025 (2 100 000,00 Kč) překročil limit 2 000 000 Kč. Plátcem DPH jsi od 1. ledna 2026, pokud ses jím nestal dřív. Přihláška k registraci se podává do 10 pracovních dnů od překročení. Po registraci přepni v nastavení na plátce DPH.',
    ],
    [
      'over the immediate limit',
      260_000_000,
      'Podle faktur v Invoo obrat za rok 2025 (2 600 000,00 Kč) překročil 2 536 500 Kč. Plátcem DPH jsi ode dne po překročení, pokud ses jím nestal dřív. Přihláška k registraci se podává do 10 pracovních dnů od překročení. Po registraci přepni v nastavení na plátce DPH.',
    ],
  ])('words the notice about a last year %s', (_, cents, text) => {
    const html = render([invoice('2025-09-02', cents)]);
    expect(html).toContain(text);
    expect(html).not.toContain('Do limitu zbývá');
  });

  it("shows this year's status after the notice about last year", () => {
    const html = render([invoice('2025-09-02', 210_000_000), invoice('2026-09-02', 260_000_000)]);
    expect(html).toMatch(
      /obrat za rok 2025 .*Pokud tvůj loňský obrat podle zákona limit nepřekročil \(třeba kvůli plněním, která se do něj nezapočítávají\), sleduj letošní obrat:.*obrat překročil 2 536 500 Kč/,
    );
  });

  it('words the disclaimer and how many undated invoices are left out', () => {
    expect(render([invoice('', 100)])).toContain(
      'Orientační přehled, ne daňová rada. Počítají se faktury z Invoo podle data vystavení a bez DPH, kromě těch s jiným IČO dodavatele, než máš v nastavení. Zákon o DPH (§ 4a a § 6) počítá uskutečněná plnění, i ta mimo Invoo, a některá vynechává. Jiná pravidla platí, když máš jen plnění bez nároku na odpočet daně (§ 6 odst. 3), nebo ti registraci zrušili kvůli ukončení činnosti (§ 6 odst. 4). Bez data vystavení, a tedy mimo výpočet: 1 faktura.',
    );
  });
});
