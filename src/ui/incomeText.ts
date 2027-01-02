import type { LumpSumRate } from '../domain/lumpSum';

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
