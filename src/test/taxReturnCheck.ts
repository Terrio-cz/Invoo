import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateXML } from 'xmllint-wasm';
import { incomeSummary, type IncomeSummary } from '../domain/incomeSummary';
import { fixtureInvoice, fixtureItem } from './invoiceFixture';

const epoFile = (name: string) => readFileSync(join(import.meta.dirname, 'epo', name), 'utf8');

const SUBSET = epoFile('dpfdp7-subset.xsd');

/** A reference file written by hand from the worked figures, never by running the code. */
export const referenceReturn = (name: 'priznani-2025.xml' | 'priznani-2024-strop.xml') => epoFile(name);

/** What the schema has against the return, our own subset unless another is given; empty when it is valid. */
export async function schemaErrors(xml: string, schema = SUBSET): Promise<string[]> {
  const { valid, errors, rawOutput } = await validateXML({
    xml: { fileName: 'priznani.xml', contents: xml },
    schema: { fileName: 'dpfdp7.xsd', contents: schema },
  });
  if (valid) return [];
  return errors.length > 0 ? errors.map((error) => error.message) : [rawOutput];
}

/** The summary of a year with one paid invoice of a non-payer for each amount. */
export function incomeOf(year: number, ...amounts: number[]): IncomeSummary {
  const invoices = amounts.map((cents, i) =>
    fixtureInvoice({
      id: `i-${i}`,
      number: `i-${i}`,
      paid: true,
      paidAt: `${year}-06-30`,
      items: [fixtureItem('Vývoj', '1', cents)],
    }),
  );
  return incomeSummary(invoices, '00001121', year);
}
