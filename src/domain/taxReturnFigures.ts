import type { IncomeSummary } from './incomeSummary';
import type { LumpSumRate } from './lumpSum';
import { SUPPORTED_TAX_YEARS, TAX_FORMS_CHECKED_ON, taxReturnForm, type TaxReturnForm } from './taxReturnForm';
import { taxReturnLines, type TaxReturnLines } from './taxReturnLines';

/** The form of the year with its lines, or why the return cannot be prefilled. */
export type TaxReturnFigures =
  { ok: false; problem: string } | { ok: true; form: TaxReturnForm; lines: TaxReturnLines };

const years = SUPPORTED_TAX_YEARS.join(', ').replace(/, (\d+)$/, ' a $1');

const refused = (problem: string): TaxReturnFigures => ({ ok: false, problem });

export function taxReturnFigures(summary: IncomeSummary, rate: LumpSumRate): TaxReturnFigures {
  const { year, counted } = summary;
  const form = taxReturnForm(year);
  if (form === 'unpublished') {
    return refused(
      `Finanční správa zatím nezveřejnila podobu souboru pro rok ${year} (ověřeno ${TAX_FORMS_CHECKED_ON}). Čísla z přehledu opiš do přiznání ručně.`,
    );
  }
  const lines = taxReturnLines(summary, rate);
  if (form === null || lines === null) return refused(`Soubor pro přiznání umíme jen za roky ${years}.`);
  if (counted.entries.length === 0) {
    return refused(`V roce ${year} není žádná tvoje zaplacená faktura s datem úhrady, není co předvyplnit.`);
  }
  // An exact sum has at most 14 digits in crowns, the most a line of the return takes.
  if (!Number.isSafeInteger(counted.cents)) {
    return refused('Součet příjmů je pro přiznání moc vysoký. Zkontroluj částky na fakturách.');
  }
  if (lines.income <= 0) {
    return refused(
      `Započtené příjmy za rok ${year} vycházejí po zaokrouhlení na celé koruny nula nebo méně. Takový rok vyplň v přiznání ručně.`,
    );
  }
  return { ok: true, form, lines };
}
