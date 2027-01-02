import type { LumpSumRate } from '../domain/lumpSum';
import { formatCzechDate } from '../domain/dates';
import type { Invoice } from '../domain/invoice';
import { daysToDue, type InvoiceStatus } from '../domain/invoiceStatus';
import type { AppStoreOutcome } from '../storage/appStore';
import { czechPlural, DAYS } from './czechPlural';

export const STATUS_LABEL: Record<InvoiceStatus, string> = {
  paid: 'Zaplaceno',
  pending: 'Čeká na platbu',
  overdue: 'Po splatnosti',
  credited: 'Zrušeno dobropisem',
  refund: 'K vrácení',
};

/** "vystaveno 02. 09. 2026", or that the date is missing. */
export function issuedLabel(invoice: Invoice): string {
  return invoice.issueDate ? `vystaveno ${formatCzechDate(invoice.issueDate)}` : 'bez data vystavení';
}

/** The due date of a list row, or that it is missing. */
export function dueDateLabel(invoice: Invoice): string {
  return invoice.dueDate ? formatCzechDate(invoice.dueDate) : 'bez data splatnosti';
}

/** "splatná za 3 dny", "2 dny po splatnosti", "zaplaceno 10. 09. 2026" (the date only when it is known). */
export function dueLabel(invoice: Invoice, today: string): string {
  if (invoice.paid) return invoice.paidAt ? `zaplaceno ${formatCzechDate(invoice.paidAt)}` : 'zaplaceno';
  if (!invoice.dueDate) return 'bez data splatnosti';
  const days = daysToDue(invoice, today);
  if (days === 0) return 'splatná dnes';
  if (days > 0) return `splatná za ${czechPlural(days, DAYS)}`;
  return `${czechPlural(-days, DAYS)} po splatnosti`;
}

/** "odesláno 10. 09. 2026"; null while the invoice is not marked as sent. */
export function sentLabel(invoice: Invoice): string | null {
  return invoice.sentAt === null ? null : `odesláno ${formatCzechDate(invoice.sentAt)}`;
}

/**
 * Said instead of "saved" after a change that did not reach the browser storage (saving off, write refused,
 * storage blocked): "Neuloženo: faktura 2026-09-001 zůstane jen do zavření stránky."
 */
export function notStored(what: string): string {
  return `Neuloženo: ${what} jen do zavření stránky.`;
}

/**
 * A success message may stand alone only when the change is stored. One kept for this visit says so; a rejected
 * change did not happen, so its reason is said instead.
 */
export function withStoredNote(message: string, outcome: AppStoreOutcome): string {
  if (outcome.result === 'rejected') return outcome.reason;
  return outcome.result === 'stored' ? message : `${message} ${notStored('změna platí')}`;
}

export const LUMP_SUM_ACTIVITY: Record<LumpSumRate, string> = {
  80: 'zemědělství, lesnictví, vodní hospodářství a řemeslné živnosti',
  60: 'ostatní živnosti',
  40: 'jiná samostatná činnost (např. autorské honoráře a nezávislá povolání)',
  30: 'nájem majetku zařazeného v obchodním majetku',
};

export const INCOME_NOTE =
  'Je to odhad, ne daňová rada. Počítají se jen faktury z Invoo označené jako zaplacené, podle data úhrady. To je den ' +
  'označení, pokud ho nikdo neopravil: hlavně kolem Nového roku ho porovnej se dnem, kdy peníze přišly. Fakturu ' +
  'zaplacenou hotově a označenou už počítáme, nepřičítej ji znovu; částečně zaplacená se po označení počítá celá ' +
  'k jednomu datu. Chybí tu přijaté zálohy a příjmy, které v Invoo nefakturuješ. U faktur plátce DPH se počítá částka ' +
  'bez DPH, u neplátce celá. Faktury bez IČO dodavatele se počítají jako tvoje. Paušál je jen pro fyzické osoby, tady ' +
  'jednou sazbou z celého příjmu; při různých sazbách rozděl příjmy zvlášť. Odhad základu daně je jen dílčí základ ' +
  'daně ze samostatné činnosti (§ 7), před odpočty. Zvolený způsob uplatnění výdajů nejde zpětně změnit. Zdroj pro ' +
  'datum přijetí a paušál: § 5 odst. 1 a § 7 odst. 7 a 8 zákona č. 586/1992 Sb.';

export const INCOME_ALL_SUPPLIERS = 'V Nastavení nemáš vyplněné IČO, proto se počítají faktury všech dodavatelů.';

export const INCOME_UNSAVED_PROFILE =
  'V Nastavení nemáš uložené údaje, za tvoje proto bereme IČO dodavatele z nejnovější faktury.';

export const INCOME_REFUNDS = 'Vrácené platby převýšily příjmy, paušál je proto 0 Kč.';

/** The state of a document in words; a credit note is about money going back, not coming in. */
export function statusText(invoice: Invoice, status: InvoiceStatus): string {
  if (!invoice.creditOf) return STATUS_LABEL[status];
  if (!invoice.creditOf.refund) return 'Vyrovnáno';
  return status === 'paid' ? 'Vráceno' : STATUS_LABEL.refund;
}

/** Said after a document was marked paid or unmarked; for a credit note that is money given back. */
export function paymentMessage({ number, creditOf }: Pick<Invoice, 'number' | 'creditOf'>, paid: boolean): string {
  if (creditOf) {
    return paid
      ? `Vrácení peněz podle dobropisu ${number} je zapsané.`
      : `Peníze podle dobropisu ${number} ještě nejsou vrácené.`;
  }
  return paid ? `Faktura ${number} je zaplacená. Dobrá práce.` : `Faktura ${number} je zpátky mezi nezaplacenými.`;
}

/** What the chip of a document says: `dueLabel`, or what credit notes made of it. */
export function stateLabel(invoice: Invoice, status: InvoiceStatus, today: string): string {
  if (invoice.creditOf) {
    if (!invoice.creditOf.refund) return 'vyrovnáno';
    if (status !== 'paid') return 'k vrácení';
    return invoice.paidAt ? `vráceno ${formatCzechDate(invoice.paidAt)}` : 'vráceno';
  }
  return status === 'credited' ? 'zrušeno dobropisem' : dueLabel(invoice, today);
}

/** The kind of a document in an export. */
export function documentKind(invoice: Invoice): string {
  return invoice.creditOf ? 'Dobropis' : 'Faktura';
}
