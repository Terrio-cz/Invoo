import { describe, expect, it } from 'vitest';
import { FakeFileHandle } from '../test/fakeLinkedFile';
import { fixtureInvoice } from '../test/invoiceFixture';
import { CURRENT_VERSION, emptyAppData } from './appData';
import { readLinkedFile, replaceLinkedFile } from './linkedFile';

const data = { ...emptyAppData(), invoices: [fixtureInvoice()] };

describe('readLinkedFile', () => {
  it.each([
    ['nothing', '', 'empty'],
    ['only white space', ' \n\t', 'empty'],
    ['a cut off backup', JSON.stringify(data).slice(0, -10), 'invalid'],
    ['JSON of another program', '{"name":"x"}', 'invalid'],
    ['an invoice with a broken amount', JSON.stringify(data).replace('80000', '"80000"'), 'invalid'],
    ['a newer version', JSON.stringify({ ...data, version: CURRENT_VERSION + 1 }), 'newer'],
    ['a backup', JSON.stringify(data), 'data'],
  ])('tells a file with %s apart', async (_case, content, kind) => {
    const file = new FakeFileHandle('data.json', content);
    expect((await readLinkedFile(file.asHandle())).kind).toBe(kind);
  });

  it('refuses a file over the size limit without reading its text', async () => {
    const file = new FakeFileHandle('data.json', '{}');
    file.size = 10 * 1024 * 1024 + 1;
    expect(await readLinkedFile(file.asHandle())).toEqual({ kind: 'tooLarge' });
    expect(file.textReads).toBe(0);
  });

  it('reports a deleted file as missing', async () => {
    expect(await readLinkedFile(new FakeFileHandle('data.json', null).asHandle())).toEqual({ kind: 'missing' });
  });
});

describe('replaceLinkedFile', () => {
  it('keeps what another computer wrote after the file was read', async () => {
    const file = new FakeFileHandle('data.json', 'old');
    file.duringWrite = () => (file.content = 'theirs');
    expect(await replaceLinkedFile(file.asHandle(), 'ours', 'old')).toBe('changed');
    expect(file.content).toBe('theirs');
  });

  it('leaves the old content when the write fails', async () => {
    const file = new FakeFileHandle('data.json', 'old');
    file.failWrite = new DOMException('', 'QuotaExceededError');
    await expect(replaceLinkedFile(file.asHandle(), 'ours', 'old')).rejects.toBe(file.failWrite);
    expect(file.content).toBe('old');
  });
});
