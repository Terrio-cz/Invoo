import { isIsoDate } from '../domain/dates';
import type { Period } from '../domain/period';
import type { ExportDate } from './accountantExport';
import { isFlag, isOneOf, isWholeWithin, usePanelChoice, type ChoiceChecks } from './panelChoice';

/** What the user picked; the rest follows the day and the supplier. */
export interface AccountantChoice {
  open: boolean;
  kind: Period['kind'];
  by: ExportDate;
  year: number;
  month: number;
  quarter: number;
  from: string;
  to: string;
}

const isDay = (value: unknown): value is string => value === '' || (typeof value === 'string' && isIsoDate(value));
const CHECKS: ChoiceChecks<AccountantChoice> = {
  open: isFlag,
  kind: isOneOf(['month', 'quarter', 'year', 'custom']),
  by: isOneOf(['issueDate', 'taxableSupplyDate']),
  year: isWholeWithin(1, 9999),
  month: isWholeWithin(1, 12),
  quarter: isWholeWithin(1, 4),
  from: isDay,
  to: isDay,
};

/** Kept over a page that opens anew, as after the access to Google Drive was renewed. */
export const useAccountantChoice = () => usePanelChoice('accountantExport', CHECKS);
