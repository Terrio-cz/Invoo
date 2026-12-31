import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { planFakturoidImport } from '../../domain/fakturoidImport';
import { emptyAppData, type AppData } from '../../storage/appData';
import { fakturoidRows, type FakturoidCells } from '../../test/fakturoidFixture';
import { fixtureInvoice, fixtureItem, fixtureProfile } from '../../test/invoiceFixture';
import { FakturoidPreview } from './FakturoidPreview';

/** A saved invoice with the customer of the fixture row; 121 000 haléřů is its total too. */
function stored(number: string, totalCents: number, supplierIco = '00001121') {
  const { customer, supplier } = fixtureInvoice();
  return fixtureInvoice({
    number,
    supplier: { ...supplier, party: { ...supplier.party, ico: supplierIco } },
    customer: { ...customer, ico: '00001121' },
    items: [fixtureItem('Vývoj', '1', totalCents)],
  });
}

const SAVED: AppData = { ...emptyAppData(), invoices: [stored('stará', 121_000), stored('zkušební', 100)] };

function markup(rows: FakturoidCells[], error: string | null = null, data = SAVED): string {
  const nothing = () => undefined;
  return renderToStaticMarkup(
    <FakturoidPreview
      plan={planFakturoidImport(fakturoidRows(...rows), data, '2026-12-15')}
      fileName="faktury.csv"
      error={error}
      onConfirm={nothing}
      onCancel={nothing}
    />,
  );
}

const numbered = (count: number): FakturoidCells[] =>
  Array.from({ length: count }, (_, i) => ({ Number: `2026-09-00${i + 1}`, 'Issued on': `2026-09-0${i + 1}` }));
const textOf = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\u00a0/g, ' ');

describe('FakturoidPreview', () => {
  it.each([
    [1, 'Přidáme 1 fakturu z 01. 09. 2026 za 1 210,00 Kč.', 'Importovat 1 fakturu'],
    [2, 'Přidáme 2 faktury od 01. 09. 2026 do 02. 09. 2026, dohromady za 2 420,00 Kč.', 'Importovat 2 faktury'],
    [5, 'Přidáme 5 faktur od 01. 09. 2026 do 05. 09. 2026, dohromady za 6 050,00 Kč.', 'Importovat 5 faktur'],
  ])('says in one sentence what %i invoices are', (count, lead, button) => {
    const text = textOf(markup(numbered(count)));
    expect(text).toContain(lead);
    expect(text).toContain(button);
  });

  it('has nothing to confirm when all the invoices are already saved', () => {
    const text = textOf(markup([{ Number: 'stará' }]));
    expect(text).toContain('Všechny faktury z tohoto souboru už v Invoo máš.');
    expect(text).not.toContain('Importovat');
  });

  it('shows at once why a file has nothing to import', () => {
    const html = markup([{ Currency: 'EUR' }]);
    expect(html).toMatch(/<details open=""><summary>Přeskočíme 1 fakturu<\/summary>/);
    expect(textOf(html)).toContain('V souboru není žádná nová faktura, kterou by Invoo umělo přidat.');
  });

  it('shows hostile text as text', () => {
    const html = markup([{ 'Your name': '<img src=x>' }, { Number: '<script>', Currency: 'EUR' }]);
    expect(html).toContain('&lt;img src=x&gt;');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toMatch(/<img|<script/);
  });

  it('does not say the invoices are in Invoo when one of them is another invoice there', () => {
    expect(textOf(markup([{ Number: 'stará' }, { Number: 'zkušební' }]))).not.toContain('už v Invoo máš.');
  });

  it.each<[string, FakturoidCells[], string[]]>([
    ['only saved ones', [{ Number: 'stará' }], []],
    ['only ones missing in Invoo', [{ Currency: 'EUR' }], ['se nepočítají do přehledu']],
    ['only one whose number another invoice holds', [{ Number: 'zkušební' }], ['se nepočítají do přehledu']],
    ['both', [{ Number: 'stará' }, { Currency: 'EUR' }], ['se nepočítají do přehledu', 'se nic nemění']],
    [
      'both while the saved ones stop counting for another IČO',
      [{ Number: 'stará' }, { Currency: 'EUR' }, { Number: '2026-12-001', 'Issued on': '2026-12-01' }],
      ['se nepočítají do přehledu'],
    ],
  ])('says which skipped invoices are missing from the overview: %s', (_, rows, said) => {
    const text = textOf(markup(rows));
    expect(['se nepočítají do přehledu', 'se nic nemění'].filter((part) => text.includes(part))).toEqual(said);
  });

  it('does not say that invoices added before under another IČO than the saved one are counted', () => {
    // The saved details are of 00001121, the file of 90000005: its invoice added earlier never counted.
    const data = { ...emptyAppData(), invoices: [stored('dřív', 121_000, '90000005')], supplier: fixtureProfile() };
    expect(textOf(markup([{ Number: 'dřív' }, { Currency: 'EUR' }], null, data))).toContain(
      'Přeskočené faktury se nepočítají do přehledu ani do obratu. U těch, které už v Invoo máš, se nic nemění.',
    );
  });

  it('does not promise to add invoices that do not fit', () => {
    const plan = {
      ...planFakturoidImport(fakturoidRows({}), emptyAppData(), '2026-12-15'),
      problem: 'Tolik faktur ne.',
    };
    const nothing = () => undefined;
    const html = renderToStaticMarkup(
      <FakturoidPreview plan={plan} fileName="faktury.csv" error={null} onConfirm={nothing} onCancel={nothing} />,
    );
    expect(textOf(html)).toContain('Faktury z tohoto souboru teď přidat nejde.');
    expect(html).not.toMatch(/Přidáme|Importovat/);
  });
});
