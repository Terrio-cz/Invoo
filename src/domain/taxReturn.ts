import type { IncomeSummary } from './incomeSummary';
import type { LumpSumRate } from './lumpSum';
import type { TaxOfficeCode } from './taxOffice';
import { taxReturnFigures } from './taxReturnFigures';
import type { TaxReturnForm } from './taxReturnForm';
import type { TaxReturnLines } from './taxReturnLines';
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
  // The schema fixes the order of the sentences: D, O, B, T. Lines 113 and 37 equal line 104 only while the
  // adjustments on lines 105 to 112 are empty, as Invoo leaves them.
  const sentences = [
    element('VetaD', [], {
      rok: String(year),
      dokument: form.document,
      k_uladis: 'DPF',
      c_ufo_cil: String(office),
      // Required, but not known to Invoo. Assumed: an ordinary return, no audit of the accounts, filed without an
      // adviser; the user changes it in the portal.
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
  const figures = taxReturnFigures(summary, rate);
  if (!figures.ok) return figures;
  const { form, lines } = figures;
  return {
    ok: true,
    xml: returnXml(form, year, lines, rate, office),
    fileName: `invoo-priznani-${year}.xml`,
    lines,
  };
}
