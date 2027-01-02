import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { parseCsv } from '../../domain/csvReader';
import { applyChoices, type ColumnChoices } from '../../domain/customerChoice';
import { CUSTOMER_LIMITS, recogniseCustomerColumns } from '../../domain/customerColumns';
import { planCustomerImport } from '../../domain/customerImport';
import { readCustomers } from '../../domain/customerRows';
import { emptyParty, type Party } from '../../domain/invoice';
import { CustomerColumnChoice } from './CustomerColumnChoice';
import { CustomerPreview } from './CustomerPreview';

const nothing = () => undefined;
const party = (overrides: Partial<Party>): Party => ({ ...emptyParty(), ...overrides });
const textOf = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

function preview(csv: string, saved: Party[] = [], unsureLetters = false): string {
  const table = recogniseCustomerColumns(parseCsv(csv, CUSTOMER_LIMITS));
  return renderToStaticMarkup(
    <CustomerPreview
      plan={planCustomerImport(readCustomers(table), saved)}
      columns={null}
      asked={false}
      unused={table.unused}
      fileName="odberatele.csv"
      unsureLetters={unsureLetters}
      error={null}
      onConfirm={nothing}
      onCancel={nothing}
    />,
  );
}

function choice(csv: string, choices: ColumnChoices = {}, asked = true): string {
  const table = recogniseCustomerColumns(parseCsv(csv, CUSTOMER_LIMITS));
  return renderToStaticMarkup(
    <CustomerColumnChoice
      chosen={applyChoices(table, choices)}
      asked={asked}
      headingError={null}
      onChoose={nothing}
      onHeading={nothing}
    />,
  );
}

const numbered = (count: number) => `Název\n${Array.from({ length: count }, (_, i) => `Ukázka ${i + 1}`).join('\n')}`;
const ALFA = party({ name: 'Alfa', city: 'Brno', ico: '90000005', dic: 'CZ90000005' });
const FULL = Array.from({ length: 5_000 }, (_, i) => party({ name: `Uložený ${i}` }));

describe('CustomerPreview', () => {
  it.each([
    [1, 'Přidáme 1 odběratele.', 'Importovat 1 odběratele'],
    [2, 'Přidáme 2 odběratele.', 'Importovat 2 odběratele'],
    [7, 'Přidáme 7 odběratelů.', 'Importovat 7 odběratelů'],
  ])('says how many of %i new customers it will add', (count, lead, button) => {
    const text = textOf(preview(numbered(count)));
    expect(text).toContain(lead);
    expect(text).toContain(button);
  });

  it.each<[string, string, Party[], string]>([
    ['all are saved', 'Název;IČO\nAlfa;90000005', [ALFA], 'Všechny odběratele ze souboru už máš.'],
    ['a title stands above them', 'Seznam;\nNázev;IČO\nAlfa;90000005', [ALFA], 'Všechny odběratele ze souboru už máš.'],
    [
      'a row beside the saved one is broken',
      'Název;IČO\nAlfa;90000005\nBeta;1;2;3',
      [ALFA],
      'V souboru není žádný odběratel, kterého by šlo přidat.',
    ],
    ['there is no room', 'Název\nAlfa\nUložený 1', FULL, 'V souboru není žádný odběratel, kterého by šlo přidat.'],
  ])('has nothing to confirm and says why when %s', (_, csv, saved, lead) => {
    const text = textOf(preview(csv, saved));
    expect(text).toContain(lead);
    expect(text).not.toMatch(/Importovat|Doplnit údaje/);
  });

  it('offers to fill in what a saved customer misses', () => {
    const text = textOf(preview('Název;Město;IČO\nAlfa;Brno;90000005', [party({ name: 'Alfa', ico: '90000005' })]));
    expect(text).toContain('U 1 uloženého doplníme chybějící adresu nebo DIČ. Ostatní uložené zůstanou beze změny.');
    expect(text).toContain('Doplnit údaje');
  });

  it('names the customers there is no room for', () => {
    expect(textOf(preview('Název\nAlfa\nBeta', FULL.slice(1)))).toContain(
      'Invoo pojme nejvýš 5 000 odběratelů. Tihle se už nevejdou. Beta',
    );
  });

  it('asks to check the letters and says what to do only when they may be wrong', () => {
    const question =
      'Zkontroluj, že ve jménech sedí háčky a čárky. Když ne, ulož tabulku v Excelu jako CSV UTF-8 a vyber ji znovu.';
    expect(textOf(preview('Název\nAlfa', [], true))).toContain(question);
    expect(textOf(preview('Název\nAlfa'))).not.toContain(question);
  });

  it('shows hostile text as text', () => {
    const html = preview('Název;<script>\n<img src=x>;1');
    expect(html).toContain('&lt;img src=x&gt;');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toMatch(/<img|<script/);
  });
});

describe('CustomerColumnChoice', () => {
  const labels = (html: string) => [...html.matchAll(/<label[^>]*for="([^"]*)">([^<]*)</g)].map(([, , label]) => label);
  const options = (html: string, field: string) =>
    [
      ...(new RegExp(`id="customer-column-${field}".*?</select>`).exec(html)?.[0] ?? '').matchAll(
        /<option[^>]*>([^<]*)/g,
      ),
    ].map(([, text]) => text);

  it('asks only for the fields that were not recognised', () => {
    expect(labels(choice('Kdo;Kód;Město;IČO\nAlfa;K1;Brno;90000005'))).toEqual([
      'Název odběratele',
      'Ulice a číslo',
      'PSČ',
      'DIČ',
    ]);
  });

  it('names a column by its heading and first value, without a heading by its place', () => {
    expect(options(choice('Kdo;Kód;Město;IČO\nAlfa;K1;Brno;90000005'), 'name')).toEqual([
      'Vyber sloupec',
      'Kdo (např. Alfa)',
      'Kód (např. K1)',
    ]);
    expect(options(choice('Jan Vzorný;Brno\nPetr Zkušební;Praha 1'), 'city')).toEqual([
      'V souboru není',
      'Sloupec 1 (např. Jan Vzorný)',
      'Sloupec 2 (např. Brno)',
    ]);
  });

  it('lists a suggested column with the recognised ones and lets another field take it', () => {
    const html = choice('Název;Kód\nAlfa;90000005', {}, false);
    expect(textOf(html)).toContain('Název odběratele: sloupec Název IČO: sloupec Kód');
    expect(html).toContain('<option value="1" selected="">Kód (např. 90000005)</option>');
    expect(options(html, 'city')).toEqual(['V souboru není', 'Kód (např. 90000005)']);
  });

  it('does not offer a column the user gave another field', () => {
    const html = choice('Jan Vzorný;Brno\nPetr Zkušební;Praha 1', { name: 0 });
    expect(options(html, 'name')).toEqual(['Sloupec 1 (např. Jan Vzorný)', 'Sloupec 2 (např. Brno)']);
    expect(options(html, 'city')).toEqual(['V souboru není', 'Sloupec 2 (např. Brno)']);
  });
});
