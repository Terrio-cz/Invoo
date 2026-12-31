import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateXML } from 'xmllint-wasm';

const SCHEMA = readFileSync(join(import.meta.dirname, 'isdoc', 'isdoc-invoice-6.0.2.xsd'), 'utf8');

/** What the official ISDOC 6.0.2 schema has against the file; empty when it is valid. */
export async function schemaErrors(xml: string): Promise<string[]> {
  const { valid, errors, rawOutput } = await validateXML({
    xml: { fileName: 'faktura.isdoc', contents: xml },
    schema: { fileName: 'isdoc-invoice-6.0.2.xsd', contents: SCHEMA },
  });
  if (valid) return [];
  return errors.length > 0 ? errors.map((error) => error.message) : [rawOutput];
}

/** The inside of every element of that name; good enough for a file the schema accepts and Invoo wrote. */
function insides(xml: string, name: string): string[] {
  const pattern = new RegExp(`<${name}(?: [^>]*)?(?:/>|>([\\s\\S]*?)</${name}>)`, 'g');
  return [...xml.matchAll(pattern)].map((match) => match[1] ?? '');
}

/** The first amount of that name in 1/100 of the currency, read as text: no float. */
function cents(xml: string, name: string): number {
  const text = insides(xml, name)[0] ?? '';
  if (!/^-?\d+\.\d{2}$/.test(text)) throw new Error(`${name} is not an amount: "${text}"`);
  return Number(text.replace('.', ''));
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/**
 * The rules the schema cannot express, as far as a file of Invoo can reach them: those of isdoc-6.0.2.sch (which no
 * Schematron processor compiles, it has syntax errors) and of the chapters 4.1, A.10 and A.11 of the format
 * description. Beyond them, the lines of a VAT group add up to its subtotal.
 */
export function ruleProblems(xml: string): string[] {
  const problems: string[] = [];
  const check = (holds: boolean, rule: string) => {
    if (!holds) problems.push(rule);
  };
  const first = (name: string) => insides(xml, name)[0];

  check(!['2', '3', '6'].includes(first('DocumentType') ?? ''), '4.1.1 a correction names its original document');
  check(first('CurrRate') === '1' && first('RefCurrRate') === '1', '4.1.3 rates are 1 without a foreign currency');
  check(!/<\w+Curr[ />]/.test(xml), '4.1.3 no amount in a foreign currency');
  const lines = insides(xml, 'InvoiceLine');
  if (first('VATApplicable') === 'false') {
    check(
      lines.every((line) => insides(line, 'VATApplicable')[0] === 'false'),
      '4.1.5 a document without VAT has no line with VAT',
    );
  }

  const taxTotal = first('TaxTotal') ?? '';
  const subtotals = insides(taxTotal, 'TaxSubTotal');
  for (const subtotal of subtotals) {
    for (const prefix of ['', 'AlreadyClaimed', 'Difference']) {
      const inclusive = cents(subtotal, `${prefix}TaxInclusiveAmount`);
      check(
        cents(subtotal, `${prefix}TaxableAmount`) + cents(subtotal, `${prefix}TaxAmount`) === inclusive,
        `A.10 ${prefix}TaxInclusiveAmount of a subtotal`,
      );
    }
    const group = (part: string) => `${insides(part, 'Percent')[0]} ${/<LocalReverseCharge>|Flag>true/.test(part)}`;
    const members = lines.filter((line) => group(line) === group(subtotal));
    for (const [ofLine, ofSubtotal] of [
      ['LineExtensionAmount', 'TaxableAmount'],
      ['LineExtensionTaxAmount', 'TaxAmount'],
      ['LineExtensionAmountTaxInclusive', 'TaxInclusiveAmount'],
    ] as const) {
      check(
        sum(members.map((line) => cents(line, ofLine))) === cents(subtotal, ofSubtotal),
        `${ofLine} of the lines at ${group(subtotal)}`,
      );
    }
  }
  const afterSubtotals = taxTotal.slice(taxTotal.lastIndexOf('</TaxSubTotal>'));
  check(cents(afterSubtotals, 'TaxAmount') === sum(subtotals.map((s) => cents(s, 'TaxAmount'))), 'A.10 TaxAmount');

  const total = first('LegalMonetaryTotal') ?? '';
  for (const prefix of ['', 'AlreadyClaimed', 'Difference']) {
    check(
      cents(total, `${prefix}TaxExclusiveAmount`) === sum(subtotals.map((s) => cents(s, `${prefix}TaxableAmount`))),
      `A.11 ${prefix}TaxExclusiveAmount`,
    );
    check(
      cents(total, `${prefix}TaxInclusiveAmount`) ===
        sum(subtotals.map((s) => cents(s, `${prefix}TaxInclusiveAmount`))),
      `A.11 ${prefix}TaxInclusiveAmount`,
    );
  }
  check(
    cents(total, 'TaxInclusiveAmount') - cents(total, 'AlreadyClaimedTaxInclusiveAmount') ===
      cents(total, 'DifferenceTaxInclusiveAmount'),
    'A.6 DifferenceTaxInclusiveAmount',
  );
  check(
    cents(total, 'DifferenceTaxInclusiveAmount') +
      cents(total, 'PayableRoundingAmount') -
      cents(total, 'PaidDepositsAmount') ===
      cents(total, 'PayableAmount'),
    'A.6 PayableAmount',
  );
  return problems;
}
