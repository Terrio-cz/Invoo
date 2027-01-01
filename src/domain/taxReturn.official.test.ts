import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { referenceReturn, schemaErrors } from '../test/taxReturnCheck';

const officialXsd = process.env.EPO_XSD;

// The official dpfdp7_epo2.xsd has no licence to redistribute it, so it is not in the repository: EPO_XSD is the path to
// a downloaded copy (the address is in taxReturnForm.ts). A wrong or empty path fails, only a missing variable skips.
describe.skipIf(officialXsd === undefined)('the official schema of the return', () => {
  const officialErrors = (xml: string) => schemaErrors(xml, readFileSync(officialXsd ?? '', 'utf8'));

  it.each(['priznani-2025.xml', 'priznani-2024-strop.xml'] as const)('accepts %s', async (name) => {
    expect(await officialErrors(referenceReturn(name))).toEqual([]);
  });

  it('rejects a return without the tax office', async () => {
    const xml = referenceReturn('priznani-2025.xml').replace(' c_ufo_cil="461"', '');
    expect((await officialErrors(xml)).join('\n')).toContain('c_ufo_cil');
  });

  it('accepts a return with the person, which the schema of the tests does not know', async () => {
    const xml = referenceReturn('priznani-2025.xml').replace('<VetaO', '<VetaP jmeno="Jan"/><VetaO');
    expect(await officialErrors(xml)).toEqual([]);
  });
});
