import { describe, expect, it } from 'vitest';
import type { MergeReport } from '../storage/mergeAppData';
import type { DraftOutcome } from '../storage/receiveTransfer';
import type { SenderState } from './transferSender';
import { resultParts, senderReport } from './moveTexts';

function result(report: Partial<MergeReport>, draft: DraftOutcome = 'none', linked = false, wasLinked = false) {
  const nothing: MergeReport = {
    invoices: 0,
    alreadyHere: 0,
    kept: [],
    marked: [],
    renumbered: [],
    movedIds: new Map(),
    profile: 'same',
    withoutLogo: [],
  };
  const outcome = { result: 'stored' as const, report: { ...nothing, ...report }, draft, linked };
  return resultParts(outcome, 'oldAddress', wasLinked);
}

describe('resultParts', () => {
  it.each<[Partial<MergeReport>, DraftOutcome, string]>([
    [{ invoices: 1 }, 'none', 'Hotovo, 1 faktura ze staré adresy je na invoo.cz.'],
    [{ invoices: 3 }, 'none', 'Hotovo, 3 faktury ze staré adresy jsou na invoo.cz.'],
    [{ invoices: 5 }, 'none', 'Hotovo, 5 faktur ze staré adresy je na invoo.cz.'],
    [{}, 'stored', 'Hotovo, rozepsaná faktura je na invoo.cz.'],
    [{}, 'finished', 'Hotovo, rozepsaná faktura už je uložená na invoo.cz.'],
    [{}, 'none', 'Hotovo, uložené údaje jsou na invoo.cz.'],
  ])('a transfer without a complication is one sentence: %j, draft %s', (report, draft, text) => {
    expect(result(report, draft)).toEqual([{ text }]);
  });

  it('names the invoices that came without their logo and says where the logo still is', () => {
    const parts = result({ invoices: 3, withoutLogo: ['002', '003 (stará adresa)'] });
    expect(parts.slice(1)).toEqual([
      {
        text: 'Tyhle faktury tu nemají logo, Invoo jich víc než 20 různých nepojme:',
        entries: ['002', '003 (stará adresa)'],
      },
      {
        text:
          'Faktury jsou v pořádku, chybí jim jen logo; potřebuješ-li ho, nech si zálohu ze staré adresy (tam ' +
          'tlačítko Stáhnout zálohu).',
      },
    ]);
  });

  it('names the invoices that are not here as they came, by the numbers they have here', () => {
    const renumbered = [{ from: '001', to: '001 (stará adresa)' }];
    const kept = [
      { number: '002', from: '002' },
      { number: '007', from: '003' },
    ];
    expect(result({ invoices: 3, renumbered, kept }).flatMap(({ entries }) => entries ?? [])).toEqual([
      '001 (stará adresa)',
      '002',
      '007 (na staré adrese 003)',
    ]);
  });

  it('says where the other version of a kept invoice is and how to get it', () => {
    const texts = result({ invoices: 1, kept: [{ number: '002', from: '002' }] }).map(({ text }) => text);
    expect(texts).toContain(
      'Jejich druhá podoba zůstala na staré adrese a další přenos ji nepřidá. Chceš-li ji mít, klikni tam na ' +
        'Stáhnout zálohu a soubor si nech.',
    );
  });

  it('names the invoices marked at the old address and not here, each with all its marks', () => {
    const marked: MergeReport['marked'] = [
      { number: '002', marks: ['paid'] },
      { number: '003', marks: ['sent', 'reminded'] },
    ];
    expect(result({ invoices: 2, alreadyHere: 2, marked }).at(-1)).toEqual({
      text:
        'Tyhle faktury mají na staré adrese označení, které tu chybí. Tady zůstaly, jak byly. Pokud to označení ' +
        'platí, nastav ho u nich na invoo.cz taky:',
      entries: ['002 (zaplacená)', '003 (odeslaná, připomenutá)'],
    });
  });

  it('says 5 invoices were here already in the neuter', () => {
    expect(result({ invoices: 5, alreadyHere: 5 })[1]).toEqual({ text: '5 už tu bylo, podruhé se nepřidalo.' });
  });

  it('asks to connect Google Drive or the file again only when none is connected here', () => {
    const again = 'Na staré adrese byl připojený soubor nebo Google Disk. Tady ho připojíš v Nastavení.';
    expect(result({ invoices: 1 }, 'none', false, true).map(({ text }) => text)).toContain(again);
    expect(result({ invoices: 1 }, 'none', true, true).map(({ text }) => text)).not.toContain(again);
  });
});

describe('senderReport', () => {
  const KEEP = 'Do té doby tu nic nemaž a starou ikonu Invoo neodebírej.';
  const ASIDE = 'Jen tady jsou i další uložená data, která se nepřenáší. Stáhni si je níž v části Další uložená data.';
  const DRAFT = 'rozepsaná faktura zůstala jen tady';
  const VERSIONS = 'tady jiné než tam a tahle jejich podoba zůstala';

  it('calls it done, whatever was stored there, and gives the advice on the old icon when nothing is left', () => {
    expect(senderReport('done', [])).toEqual({
      text: 'Hotovo, přenos na invoo.cz je za tebou. Tady zůstalo všechno taky.',
      advice: true,
    });
  });

  it.each<[SenderState, string]>([
    ['draftLeft', `Přenos na invoo.cz proběhl, ale ${DRAFT}. Jak ji přenést, najdeš v druhém okně. ${KEEP}`],
    [
      'versionsLeft',
      `Faktury jsou na invoo.cz. Některé z nich jsou ale ${VERSIONS} jen tady. Které to jsou a co s nimi, najdeš v ` +
        `druhém okně. ${KEEP}`,
    ],
    [
      'bothLeft',
      `Přenos na invoo.cz proběhl, ale ${DRAFT}. Některé faktury jsou navíc ${VERSIONS} taky jen tady. Co s tím, najdeš ` +
        `v druhém okně. ${KEEP}`,
    ],
  ])('after %s says what stayed and to keep everything, without Hotovo and the advice', (state, text) => {
    expect(senderReport(state, [])).toEqual({ text, advice: false });
  });

  it.each<[SenderState, string]>([
    ['done', `Přenos na invoo.cz je za tebou. Tady zůstalo všechno taky. ${ASIDE} ${KEEP}`],
    ['draftLeft', `Rozepsaná faktura zůstala jen tady. Jak ji přenést, najdeš v druhém okně. ${ASIDE} ${KEEP}`],
    [
      'versionsLeft',
      `Faktury jsou na invoo.cz. Některé z nich jsou ale ${VERSIONS} jen tady. Které to jsou a co s nimi, najdeš v ` +
        `druhém okně. ${ASIDE} ${KEEP}`,
    ],
    [
      'bothLeft',
      `Rozepsaná faktura zůstala jen tady. Některé faktury jsou navíc ${VERSIONS} taky jen tady. Co s tím, najdeš v ` +
        `druhém okně. ${ASIDE} ${KEEP}`,
    ],
  ])('after %s with other stored data offered names its section and claims nothing else moved', (state, text) => {
    expect(senderReport(state, ['olderTab', 'unreadable'])).toEqual({ text, advice: false });
  });

  it.each<[SenderState]>([['refused'], ['unclear'], ['closed'], ['sent'], ['unanswered']])(
    'gives no advice after %s',
    (state) => {
      expect(senderReport(state, ['olderTab']).advice).toBe(false);
      expect(senderReport(state, []).advice).toBe(false);
    },
  );

  it('says of a transfer nobody answered to look into the other window and to delete nothing', () => {
    expect(senderReport('unanswered', []).text).toBe(
      'Přenos trvá déle, než má. Jak dopadl, najdeš v druhém okně. Dokud to nevíš, nic tu nemaž a starou ikonu Invoo ' +
        'neodebírej.',
    );
  });
});
