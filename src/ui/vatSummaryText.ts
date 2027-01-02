import type { VatTreatment } from '../domain/invoice';
import { formatCzk } from '../domain/money';
import type { VatPeriod } from '../domain/vatPeriod';
import { czechPlural, INVOICES } from './czechPlural';

// Read by the screen, the print and the CSV alike.

const MONTH = new Intl.DateTimeFormat('cs-CZ', { month: 'long', timeZone: 'UTC' });

export function vatPeriodLabel(period: VatPeriod): string {
  const year = String(period.year).padStart(4, '0');
  if (period.kind === 'quarter') return `${period.quarter}. čtvrtletí ${year}`;
  return `${MONTH.format(Date.UTC(2000, period.month - 1, 1))} ${year}`;
}

/** "Sazba" also keeps a spreadsheet from turning "21 %" into 0,21. */
export function vatRowLabel(treatment: VatTreatment): string {
  return treatment === 'reverseCharge' ? 'Přenesená daňová povinnost (daň přizná odběratel)' : `Sazba ${treatment} %`;
}

export function vatSummaryTitle(period: VatPeriod): string {
  return `DPH z vystavených faktur za ${vatPeriodLabel(period)}`;
}

export function nonPayerText(count: number): string {
  return `Faktury vystavené jako neplátce DPH se nepočítají, v tomhle období podle data vystavení: ${czechPlural(count, INVOICES)}.`;
}

/** Why the bases of an imported invoice do not add up to its total. */
export function vatRoundingText(cents: number): string {
  return `Zaokrouhlení z Fakturoidu (${formatCzk(cents)}) není plnění, do základu ho nepočítáme.`;
}

export const VAT_NOTE =
  'Je to pomůcka, ne přiznání k DPH ani daňová rada. Sčítáme částky z faktur v Invoo vystavených jako plátce, podle ' +
  'DUZP (data zdanitelného plnění). Chybí tu přijaté faktury a odpočet, přijaté zálohy a všechno, co v Invoo ' +
  'nefakturuješ. U sazby 0 % Invoo neví, proč na faktuře daň není, správný řádek přiznání si ověř. Faktury bez IČO ' +
  'dodavatele počítáme jako tvoje. Faktury z Fakturoidu s odečtenou zálohou počítáme celé, DPH ze zálohy si ' +
  'ověř, ať ji nepřiznáš dvakrát.';

/** Said only where the report holds a credit note. */
export const VAT_CREDIT_NOTE =
  'Dobropis se počítá podle dne opravy. Když ho vystavíš nebo pošleš později, počítá se až podle toho pozdějšího dne.';
