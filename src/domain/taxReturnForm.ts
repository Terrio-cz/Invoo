/** The file of a personal income tax return as the EPO portal of the tax administration reads it. */
export interface TaxReturnForm {
  /** The element of the return. */
  element: string;
  /** The code of the document inside it. */
  document: string;
  /** The version of the published description. */
  version: string;
}

/** The day TAX_RETURN_FORMS was last compared with the published descriptions, as the refusal shows it. */
export const TAX_FORMS_CHECKED_ON = '1. 1. 2027';

const DPFDP7: TaxReturnForm = { element: 'DPFDP7', document: 'DP7', version: '01.01.02' };

/**
 * https://adisspr.mfcr.cz/dpr/adis/idpr_pub/epo2_info/popis_struktury_detail.faces?zkratka=DPFDP7, version 01.01.02
 * of 23. 9. 2025, checked 2027-01-01: "rok DAP může být pouze 2024 nebo 2025". Its schema dpfdp7_epo2.xsd does not check
 * the year; the one used has the SHA-256 12019f3db4b4cf302deb9b009005e1529e58b019e73bc95442df40134c332932.
 */
const TAX_RETURN_FORMS: Partial<Record<number, TaxReturnForm | 'unpublished'>> = {
  2024: DPFDP7,
  2025: DPFDP7,
  2026: 'unpublished',
};

/** The form of a year's return; null for a year Invoo does not know. */
export function taxReturnForm(year: number): TaxReturnForm | 'unpublished' | null {
  return TAX_RETURN_FORMS[year] ?? null;
}

export const SUPPORTED_TAX_YEARS: readonly number[] = Object.keys(TAX_RETURN_FORMS)
  .map(Number)
  .filter((year) => TAX_RETURN_FORMS[year] !== 'unpublished');
