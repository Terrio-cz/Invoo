import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { emptyAppData } from '../../../storage/appData';
import { fixtureCredit, fixtureInvoice } from '../../../test/invoiceFixture';
import { DataSection } from './DataSection';
import type { SettingsState } from './useSettings';

const linked = vi.hoisted(() => ({ link: { kind: 'none' } }));
vi.mock('../../linkedFileContext', () => ({ useLinkedFile: () => ({ link: linked.link, place: 'browser' }) }));
vi.mock('../../components/KeepStorageNote', () => ({ KeepStorageNote: () => 'keep-note' }));
vi.mock('../../components/DriveCard', () => ({ DriveCard: () => null }));
vi.mock('../../components/LinkedFileOption', () => ({ LinkedFileOption: () => null }));

describe('DataSection', () => {
  it('counts a credit note as a credit note, in the browser and in the backup to restore', () => {
    const invoice = fixtureInvoice();
    const data = { ...emptyAppData(), invoices: [invoice, fixtureCredit(invoice)] };
    const settings = {
      data,
      storing: true,
      canWrite: true,
      newer: false,
      pending: { fileName: 'zaloha.json', data },
      fileInput: { current: null },
    } as unknown as SettingsState;
    const text = renderToStaticMarkup(<DataSection settings={settings} />).replace(/<[^>]*>/g, '');
    expect(text.match(/1 faktura a 1 dobropis/g)).toHaveLength(2);
  });

  it('says nothing about the browser keeping data that a paused link holds elsewhere', () => {
    const settings = {
      data: emptyAppData(),
      storing: true,
      pending: null,
      fileInput: { current: null },
    } as unknown as SettingsState;
    const draw = () => renderToStaticMarkup(<DataSection settings={settings} />);
    expect(draw()).toContain('keep-note');
    linked.link = { kind: 'paused' };
    expect(draw()).not.toContain('keep-note');
    linked.link = { kind: 'none' };
  });
});
