import { parseCsv } from '../domain/csvReader';
import { FAKTUROID_LIMITS, readFakturoidExport, type FakturoidRow } from '../domain/fakturoidExport';
import { readCsvText } from '../storage/csvFile';

/** The rows of a Fakturoid export; rejects with a Czech sentence for a file that is none. */
export async function readFakturoidFile(file: File): Promise<FakturoidRow[]> {
  return readFakturoidExport(parseCsv(await readCsvText(file), FAKTUROID_LIMITS));
}
