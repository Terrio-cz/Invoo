import { parseCsv } from '../domain/csvReader';
import { CUSTOMER_LIMITS, recogniseCustomerColumns, type CustomerTable } from '../domain/customerColumns';
import { readCustomerCsvText } from '../storage/csvFile';

export interface CustomerFile {
  rows: string[][];
  /** The columns as recognised without the user. */
  table: CustomerTable;
  /** The letters may be wrong, see `readCustomerCsvText`. */
  unsureLetters: boolean;
}

/** The table of a customer list; rejects with a Czech sentence for a file that is none. */
export async function readCustomerFile(file: File): Promise<CustomerFile> {
  const { text, unsureLetters } = await readCustomerCsvText(file);
  const rows = parseCsv(text, CUSTOMER_LIMITS);
  return { rows, table: recogniseCustomerColumns(rows), unsureLetters };
}
