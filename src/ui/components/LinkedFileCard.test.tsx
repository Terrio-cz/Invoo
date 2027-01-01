import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { emptyAppData, type AppData } from '../../storage/appData';
import type { LinkState } from '../../storage/linkedFileState';
import { MemoryStorage } from '../../storage/memoryStorage';
import { FakeBrowser, FakeTab } from '../../test/fakeLinkedFile';
import { fixtureInvoice } from '../../test/invoiceFixture';
import { LinkedFileCard } from './LinkedFileCard';

const { sync } = new FakeTab(new FakeBrowser(new MemoryStorage()));
const withInvoice = (number: string): AppData => ({
  ...emptyAppData(),
  invoices: [fixtureInvoice({ id: number, number })],
});
const cardOf = (link: LinkState) =>
  renderToStaticMarkup(<LinkedFileCard support="ok" sync={sync} link={link} replaced={null} />);

describe('LinkedFileCard', () => {
  it('in a browser without file access explains the limit and offers no linking', () => {
    const html = renderToStaticMarkup(
      <LinkedFileCard support="unsupported" sync={null} link={{ kind: 'off' }} replaced={null} />,
    );
    expect(html).toContain('Jde to v Chromu nebo Edgi na počítači. Tady si dál stahuj zálohu ručně.');
    expect(html).not.toContain('<button');
  });

  it('highlights nothing while nothing needs attention, and does once the link was forgotten', () => {
    expect(cardOf({ kind: 'off' })).not.toContain('btn--primary');
    expect(cardOf({ kind: 'forgotten' })).toContain('btn--primary');
  });

  it('in a conflict describes both versions and offers to choose or download each', () => {
    const html = cardOf({
      kind: 'conflict',
      name: 'data.json',
      local: withInvoice('2026-09-001'),
      file: withInvoice('2026-09-002'),
      fileText: '',
      foreign: false,
    });
    const number = (text: string) => `<span class="linked-file__number">${text}</span>`;
    expect(html).toContain(`bez údajů dodavatele, poslední faktura ${number('2026-09-001')} z 02. 09. 2026`);
    expect(html).toContain(`bez údajů dodavatele, poslední faktura ${number('2026-09-002')} z 02. 09. 2026`);
    expect([...html.matchAll(/<button[^>]*>([^<]*)/g)].map((match) => match[1])).toEqual([
      'Nechat data z prohlížeče',
      'Načíst data ze souboru',
      'Stáhnout verzi z prohlížeče',
      'Stáhnout verzi ze souboru',
      'Odpojit soubor',
    ]);
  });

  it('for a forgotten file offers to link it again or to let it go', () => {
    const html = cardOf({ kind: 'forgotten' });
    expect(html).toContain('Prohlížeč zapomněl připojený soubor. Připoj ho znovu.');
    expect([...html.matchAll(/<button[^>]*>([^<]*)/g)].map((match) => match[1])).toEqual([
      'Připojit existující soubor',
      'Založit nový soubor',
      'Odpojit soubor',
    ]);
  });

  it.each([
    ['an invalid file', 'invalid', '{', true],
    ['a file of a newer Invoo', 'newer', null, false],
    ['a missing file', 'missing', null, false],
  ] as const)(
    'for %s offers overwriting only when there is nothing readable in it',
    (_case, problem, text, offered) => {
      const html = cardOf({ kind: 'problem', name: 'data.json', problem, text });
      expect(html.includes('Přepsat soubor daty z prohlížeče')).toBe(offered);
    },
  );
});
