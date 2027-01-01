import type { IncomeSummary } from './incomeSummary';
import type { LumpSumRate } from './lumpSum';
import { SUPPORTED_TAX_YEARS, TAX_FORMS_CHECKED_ON, taxReturnForm } from './taxReturnForm';
import { taxReturnLines } from './taxReturnLines';

const years = SUPPORTED_TAX_YEARS.join(', ').replace(/, (\d+)$/, ' a $1');
const UNSUPPORTED_YEAR = `Soubor pro přiznání umíme jen za roky ${years}.`;

/** Why the return of the year cannot be prefilled, or null. */
export function taxReturnProblem(summary: IncomeSummary, rate: LumpSumRate): string | null {
  const { year, counted } = summary;
  const form = taxReturnForm(year);
  if (form === 'unpublished') {
    return `Finanční správa zatím nezveřejnila podobu souboru pro rok ${year} (ověřeno ${TAX_FORMS_CHECKED_ON}). Čísla z přehledu opiš do přiznání ručně.`;
  }
  if (form === null) return UNSUPPORTED_YEAR;
  if (counted.entries.length === 0) {
    return `V roce ${year} není žádná zaplacená faktura s datem úhrady, není co předvyplnit.`;
  }
  // An exact sum has at most 14 digits in crowns, the most a line of the return takes.
  if (!Number.isSafeInteger(counted.cents)) {
    return 'Součet příjmů je pro přiznání moc vysoký. Zkontroluj částky na fakturách.';
  }
  const lines = taxReturnLines(summary, rate);
  if (lines === null) return UNSUPPORTED_YEAR;
  if (lines.income <= 0) {
    return 'Vrácené platby vyrovnaly nebo převýšily příjmy. Takový rok vyplň v přiznání ručně.';
  }
  return null;
}
