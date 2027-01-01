import { describe, expect, it } from 'vitest';
import type { MergeReport } from '../storage/mergeAppData';
import type { DraftOutcome } from '../storage/receiveTransfer';
import { resultParts } from './moveTexts';

function result(report: Partial<MergeReport>, draft: DraftOutcome = 'none', linked = false, wasLinked = false) {
  const nothing: MergeReport = {
    invoices: 0,
    alreadyHere: 0,
    kept: [],
    renumbered: [],
    movedIds: new Map(),
    profile: 'same',
    withoutLogo: 0,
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

  it('says 5 invoices were here already in the neuter', () => {
    expect(result({ invoices: 5, alreadyHere: 5 })[1]).toEqual({ text: '5 už tu bylo, podruhé se nepřidalo.' });
  });

  it('asks to connect Google Drive or the file again only when none is connected here', () => {
    const again = 'Na staré adrese byl připojený soubor nebo Google Disk. Tady ho připojíš v Nastavení.';
    expect(result({ invoices: 1 }, 'none', false, true).map(({ text }) => text)).toContain(again);
    expect(result({ invoices: 1 }, 'none', true, true).map(({ text }) => text)).not.toContain(again);
  });
});
