import type { AsideText, OldData } from '../storage/oldAddressData';
import type { TransferOutcome, TransferRefusal } from '../storage/receiveTransfer';
import { czechPlural, type PluralForms } from '../ui/czechPlural';
import type { SenderState } from './transferSender';

const STORED: PluralForms = ['fakturu', 'faktury', 'faktur'];

/** What lies at the old address and what to do with it. */
export function storedText({ state, data, draft }: OldData): string {
  if (state === 'unreadable') {
    return (
      'Uložená data se tu nedají přečíst, proto je nejde přenést. Stáhni si je do souboru a nech si ho. Máš-li ' +
      'starší zálohu, přidej ji na invoo.cz podle postupu na téhle stránce.'
    );
  }
  if (state === 'tooLarge') return 'Uložených dat je víc, než jde přenést. Stáhni si je do souboru a nech si ho.';
  const count = data.invoices.length;
  const stored = state === 'newer' ? 'uložené faktury' : count > 0 ? czechPlural(count, STORED) : '';
  const unsaved = stored ? 'jednu rozepsanou' : 'rozepsanou fakturu';
  const what = [stored, draft ? unsaved : ''].filter(Boolean).join(' a ');
  return `Máš tu ${what || 'uložené svoje údaje'}. Přeneseš všechno jedním tlačítkem. Tady zůstanou taky, nic se nesmaže.`;
}

export const STORAGE_BLOCKED_HERE =
  'Prohlížeč téhle stránce nedovoluje číst uložená data, takže se k nim Invoo nedostane. Pokud tu máš faktury, otevři ' +
  'ji v běžném okně (ne v soukromém) nebo jí v nastavení prohlížeče povol ukládání a obnov ji.';

export const ONLY_ASIDE = 'Faktury k přenesení tu nejsou, zbyla tu jen další uložená data. Můžeš si je stáhnout.';

export const SENDER_TEXT: Record<SenderState, string> = {
  idle: '',
  waiting: 'Otevírám invoo.cz v novém okně…',
  slow:
    'Invoo.cz se zatím neozvalo. Nech obě okna otevřená, pořád to zkouším. Když to nepůjde, přenes faktury souborem, ' +
    'postup máš na téhle stránce.',
  sent: 'Přenáším faktury…',
  done: 'Hotovo, faktury jsou na invoo.cz. Tady zůstaly taky.',
  refused: 'Na invoo.cz se nic neuložilo. Proč a co s tím, najdeš v druhém okně. Tady zůstalo všechno, jak bylo.',
  blocked:
    'Prohlížeč neotevřel nové okno. Povol téhle stránce vyskakovací okna a klikni znovu, nebo faktury přenes ' +
    'souborem, postup máš na téhle stránce.',
  closed: 'Okno s invoo.cz se zavřelo dřív, než přenos skončil. Klikni na tlačítko znovu.',
};

export const ASIDE_BUTTON: Record<AsideText['kind'] | 'replaced', string> = {
  unreadable: 'Stáhnout data, která nešla přečíst',
  olderTab: 'Stáhnout data ze starší záložky',
  replaced: 'Stáhnout nahrazenou verzi faktur',
};

/** Where what is being taken over comes from. */
export type TransferSource = 'oldAddress' | 'file';

const FROM: Record<TransferSource, PluralForms> = {
  oldAddress: ['faktura ze staré adresy je', 'faktury ze staré adresy jsou', 'faktur ze staré adresy je'],
  file: ['faktura ze souboru je', 'faktury ze souboru jsou', 'faktur ze souboru je'],
};
const ALREADY_HERE: PluralForms = [
  'už tu byla, podruhé se nepřidala',
  'už tu byly, podruhé se nepřidaly',
  'už tu bylo, podruhé se nepřidaly',
];
const WITHOUT_LOGO: PluralForms = ['faktuře', 'fakturám', 'fakturám'];
const NOTHING_CHANGED = 'Nic se nepřeneslo a na obou adresách zůstalo všechno, jak bylo.';

const REFUSAL: Record<Exclude<TransferRefusal, 'notMergeable'>, string> = {
  storageBlocked:
    'Prohlížeč tady nedovoluje ukládat data (soukromé okno nebo zakázané úložiště). Otevři invoo.cz v běžném okně, ' +
    'nebo ukládání povol, a přenes faktury znovu.',
  incomingEmpty: 'Nejsou tu žádné faktury ani uložené údaje. Zkontroluj, že je to správný prohlížeč nebo soubor.',
  incomingUnreadable:
    'Data ze staré adresy se nedají přečíst. Stáhni si je tam do souboru a nech si ho. Máš-li starší zálohu, vyber ji tady.',
  incomingNewer: 'Faktury uložila novější verze Invoo, než je tahle stránka. Obnov ji a zkus to znovu.',
  incomingTooLarge: 'Dat je víc než 10 MB, tolik jich Invoo nepojme.',
  targetUnreadable:
    'Data, která už na invoo.cz máš, se nedají přečíst. Otevři Invoo, nahoře na stránce najdeš, co s nimi. Potom ' +
    'přenes faktury znovu.',
  targetNewer:
    'Data, která už na invoo.cz máš, uložila novější verze Invoo. Obnov tuhle stránku a přenes faktury znovu.',
  noRoom: 'Do prohlížeče se faktury nevešly. Smaž na invoo.cz faktury, které nepotřebuješ, a přenes je znovu.',
};

export function refusalText(outcome: Extract<TransferOutcome, { result: 'refused' }>): string {
  if (outcome.reason === 'notMergeable') return outcome.message ?? NOTHING_CHANGED;
  return `${REFUSAL[outcome.reason]} ${NOTHING_CHANGED}`;
}

/** Said when a chosen file could not even be read; the reason comes from the reader. */
export function unreadableFileText(reason: string): string {
  return `${reason} ${NOTHING_CHANGED}`;
}

/** A part of the result: a sentence, and the invoices it is about. */
export interface ResultPart {
  text: string;
  entries?: string[];
}

/** What the transfer did, the main sentence first; the others only when they apply. */
export function resultParts(
  { report, draft, linked }: Extract<TransferOutcome, { result: 'stored' }>,
  source: TransferSource,
  /** A file or Google Drive was linked where the invoices come from. */
  wasLinked: boolean,
): ResultPart[] {
  const { invoices, alreadyHere, renumbered, kept, profile, withoutLogo } = report;
  const parts: ResultPart[] = [];
  const say = (applies: boolean, text: string, entries?: string[]) => {
    if (applies) parts.push(entries ? { text, entries } : { text });
  };
  const other = draft === 'stored' ? 'rozepsaná faktura je' : 'uložené údaje jsou';
  say(true, `Hotovo, ${invoices > 0 ? czechPlural(invoices, FROM[source]) : other} na invoo.cz.`);
  say(alreadyHere > 0, `${czechPlural(alreadyHere, ALREADY_HERE)}.`);
  say(
    renumbered.length > 0,
    'Tahle čísla už má na invoo.cz jiná faktura. Přenesené proto mají za číslem označení, změníš ho v úpravě faktury:',
    renumbered.map(({ to }) => to),
  );
  say(kept.length > 0, 'Tyhle faktury už na invoo.cz byly, ale liší se. Zůstaly tak, jak jsou na invoo.cz:', kept);
  say(withoutLogo > 0, `${czechPlural(withoutLogo, WITHOUT_LOGO)} chybí logo, Invoo jich víc než 20 různých nepojme.`);
  say(profile === 'kept', 'Tvoje údaje v Nastavení zůstaly ty z invoo.cz.');
  say(draft === 'stored' && invoices > 0, 'Rozepsaná faktura je tu taky, pokračuj v ní přes Nová faktura.');
  say(
    draft === 'kept',
    'Rozepsaná faktura zůstala na staré adrese, protože tady máš rozepsanou jinou. Až tu zdejší uložíš, přenes ' +
      'faktury znovu.',
  );
  say(
    draft === 'failed',
    'Rozepsaná faktura se sem už nevešla a zůstala na staré adrese. Smaž faktury, které nepotřebuješ, a přenes je znovu.',
  );
  say(linked, 'Až Invoo otevřeš, uloží se přidané faktury i do připojeného souboru nebo na Google Disk.');
  say(wasLinked && !linked, 'Na staré adrese byl připojený soubor nebo Google Disk. Tady ho připojíš v Nastavení.');
  return parts;
}
