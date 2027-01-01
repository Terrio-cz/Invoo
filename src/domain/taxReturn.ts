import type { IncomeSummary } from './incomeSummary';
import type { LumpSumRate } from './lumpSum';
import type { TaxOfficeCode } from './taxOffice';
import { taxReturnForm, type TaxReturnForm } from './taxReturnForm';
import { taxReturnLines, type TaxReturnLines } from './taxReturnLines';
import { taxReturnProblem } from './taxReturnProblem';
import { element, xmlDocument } from './xml';

export type TaxReturn =
  { ok: false; problem: string } | { ok: true; xml: string; fileName: string; lines: TaxReturnLines };

function returnXml(
  form: TaxReturnForm,
  year: number,
  { income, expenses, difference }: TaxReturnLines,
  rate: LumpSumRate,
  office: TaxOfficeCode,
): string {
  // The schema fixes the order of the sentences: D, O, B, T.
  const sentences = [
    element('VetaD', [], {
      rok: String(year),
      dokument: form.document,
      k_uladis: 'DPF',
      c_ufo_cil: String(office),
      // An ordinary return, without an audit and a tax adviser.
      dap_typ: 'B',
      audit: 'N',
      pln_moc: 'N',
      zdobd_od: `01.01.${year}`,
      zdobd_do: `31.12.${year}`,
    }),
    element('VetaO', [], { kc_zd7: String(difference) }),
    element('VetaB', [], { priloha1: '1' }),
    element('VetaT', [], {
      kc_prij7: String(income),
      kc_vyd7: String(expenses),
      kc_hosp_rozd: String(difference),
      kc_zd7p: String(difference),
      vyd7proc: 'A',
      pr_sazba: String(rate),
      pr_prij7: String(income),
      pr_vyd7: String(expenses),
      celk_pr_prij7: String(income),
      celk_pr_vyd7: String(expenses),
    }),
  ];
  return xmlDocument(
    element('Pisemnost', [element(form.element, sentences, { verzePis: form.version })], { nazevSW: 'Invoo' }),
  );
}

/**
 * The income tax return of a year, prefilled with what Invoo knows: line 37 and annex 1 with lump-sum expenses. The
 * rest, the person included, is left for the user to fill in the portal. A person's DIČ usually holds their birth
 * number, so nothing of the supplier may get in.
 */
export function taxReturn(summary: IncomeSummary, rate: LumpSumRate, office: TaxOfficeCode): TaxReturn {
  const { year } = summary;
  const problem = taxReturnProblem(summary, rate);
  if (problem !== null) return { ok: false, problem };
  const form = taxReturnForm(year);
  const lines = taxReturnLines(summary, rate);
  if (form === null || form === 'unpublished' || lines === null) throw new Error(`No tax return for ${year}`);
  return {
    ok: true,
    xml: returnXml(form, year, lines, rate, office),
    fileName: `invoo-priznani-${year}.xml`,
    lines,
  };
}
