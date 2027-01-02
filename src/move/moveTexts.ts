import type { InvoiceMark } from '../domain/invoiceMark';
import type { AsideText, OldData } from '../storage/oldAddressData';
import type { TransferOutcome, TransferRefusal } from '../storage/receiveTransfer';
import { czechPlural, type PluralForms } from '../ui/czechPlural';
import type { LeftState, SenderState } from './transferSender';

const STORED: PluralForms = ['fakturu', 'faktury', 'faktur'];

/** What lies at the old address and what to do with it. `byFile`: the file is the way to go, not the button. */
export function storedText({ state, data, draft }: OldData, byFile: boolean): string {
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
  const way = byFile ? 'Z ikony na ploše faktury přeneseš souborem:' : 'Přeneseš všechno jedním tlačítkem.';
  const stays = 'Tady zůstane všechno taky, nic se nesmaže.';
  const found = `Máš tu ${what || 'uložené svoje údaje'}.`;
  return byFile ? `${found} ${stays} ${way}` : `${found} ${way} ${stays}`;
}

export const STORAGE_BLOCKED_HERE =
  'Prohlížeč téhle stránce nedovoluje číst uložená data, takže se k nim Invoo nedostane. Pokud tu máš faktury, otevři ' +
  'ji v běžném okně (ne v soukromém) nebo jí v nastavení prohlížeče povol ukládání a obnov ji.';

export const ONLY_ASIDE = 'Faktury k přenesení tu nejsou, zbyla tu jen další uložená data. Můžeš si je stáhnout.';

const KEEP_ALL_HERE = 'Do té doby tu nic nemaž a starou ikonu Invoo neodebírej.';
const OTHER_VERSIONS = 'tady jiné než tam a tahle jejich podoba zůstala';
/** Names the section by its heading (old-address/index.html). */
const ASIDE_ONLY_HERE =
  'Jen tady jsou i další uložená data, která se nepřenáší. Stáhni si je níž v části Další uložená data.';

/**
 * What stayed at the old address only, and where to read what to do about it. `draft`: how the sentence on the
 * unsaved invoice starts.
 */
const LEFT_TEXT: Record<LeftState, (draft: string) => string> = {
  draftLeft: (draft) => `${draft}. Jak ji přenést, najdeš v druhém okně.`,
  versionsLeft: () =>
    `Faktury jsou na invoo.cz. Některé z nich jsou ale ${OTHER_VERSIONS} jen tady. Které to jsou a co s nimi, ` +
    'najdeš v druhém okně.',
  bothLeft: (draft) =>
    `${draft}. Některé faktury jsou navíc ${OTHER_VERSIONS} taky jen tady. Co s tím, najdeš v druhém okně.`,
};

const SENDER_TEXT: Record<Exclude<SenderState, LeftState>, string> = {
  idle: '',
  waiting: 'Otevírám invoo.cz v novém okně…',
  slow:
    'Invoo.cz se zatím neozvalo. Nech obě okna otevřená, pořád to zkouším. Když to nepůjde, přenes faktury souborem, ' +
    'postup máš na téhle stránce.',
  sent: 'Přenáším faktury…',
  unanswered:
    'Přenos trvá déle, než má. Jak dopadl, najdeš v druhém okně. Dokud to nevíš, nic tu nemaž a starou ikonu Invoo ' +
    'neodebírej.',
  done: 'Hotovo, přenos na invoo.cz je za tebou. Tady zůstalo všechno taky.',
  refused: 'Na invoo.cz se nic neuložilo. Proč a co s tím, najdeš v druhém okně. Tady zůstalo všechno, jak bylo.',
  unclear: 'Invoo.cz odpovědělo. Jak přenos dopadl a co dál, najdeš v druhém okně. Tady nic nemaž.',
  blocked:
    'Prohlížeč neotevřel nové okno. Povol téhle stránce vyskakovací okna a klikni znovu, nebo faktury přenes ' +
    'souborem, postup máš na téhle stránce.',
  closed: 'Okno s invoo.cz se zavřelo dřív, než přenos skončil. Klikni na tlačítko znovu.',
};

/** Stored data the old address offers as a file, as no transfer takes it. */
export type AsideKind = AsideText['kind'] | 'replaced';

export const ASIDE_BUTTON: Record<AsideKind, string> = {
  unreadable: 'Stáhnout data, která nešla přečíst',
  olderTab: 'Stáhnout data ze starší záložky',
  replaced: 'Stáhnout nahrazenou verzi faktur',
  draft: 'Stáhnout rozepsanou fakturu',
};

const ADD_AS_BACKUP =
  'Chybí-li ti na invoo.cz něco, co tu je, přidej tam ten soubor stejně jako zálohu. Můžou se tak vrátit i faktury, ' +
  'které jsi mezitím smazal.';

/** What the file is good for. */
export const ASIDE_NOTE: Record<AsideKind, string> = {
  unreadable:
    'Invoo je přečíst neumí, na invoo.cz se přidat nedají. Soubor si nech pro případ, že ti nějaká faktura chybí.',
  olderTab: ADD_AS_BACKUP,
  replaced: ADD_AS_BACKUP,
  draft: 'Ta se přenést nedá. Otevři si soubor jako text a na invoo.cz ji podle něj vyplň znovu.',
};

/**
 * What the old address says of the transfer. `advice`: it may say what to do with the old icon, with which the
 * browser can remove all that is stored here. Not while `aside` is offered: that is here only, whatever was moved.
 */
export function senderReport(state: SenderState, aside: readonly AsideKind[]): { text: string; advice: boolean } {
  const offered = aside.length > 0;
  if (state === 'done') {
    if (!offered) return { text: SENDER_TEXT.done, advice: true };
    const moved = 'Přenos na invoo.cz je za tebou. Tady zůstalo všechno taky.';
    return { text: `${moved} ${ASIDE_ONLY_HERE} ${KEEP_ALL_HERE}`, advice: false };
  }
  if (state !== 'draftLeft' && state !== 'versionsLeft' && state !== 'bothLeft') {
    return { text: SENDER_TEXT[state], advice: false };
  }
  // "Ostatní" would take in the other stored data, which is not at invoo.cz.
  const draft = offered
    ? 'Rozepsaná faktura zůstala jen tady'
    : 'Přenos na invoo.cz proběhl, ale rozepsaná faktura zůstala jen tady';
  return {
    text: [LEFT_TEXT[state](draft), ...(offered ? [ASIDE_ONLY_HERE] : []), KEEP_ALL_HERE].join(' '),
    advice: false,
  };
}

/** Where what is being taken over comes from. */
export type TransferSource = 'oldAddress' | 'file';

const FROM: Record<TransferSource, PluralForms> = {
  oldAddress: ['faktura ze staré adresy je', 'faktury ze staré adresy jsou', 'faktur ze staré adresy je'],
  file: ['faktura ze souboru je', 'faktury ze souboru jsou', 'faktur ze souboru je'],
};
const ALREADY_HERE: PluralForms = [
  'už tu byla, podruhé se nepřidala',
  'už tu byly, podruhé se nepřidaly',
  'už tu bylo, podruhé se nepřidalo',
];
const MARK: Record<InvoiceMark, string> = { paid: 'zaplacená', sent: 'odeslaná', reminded: 'připomenutá' };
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
  draftKept:
    'Na staré adrese je jen rozepsaná faktura a tady máš rozepsanou jinou. Otevři Invoo, ulož ji přes Nová faktura a ' +
    'potom přenes tu ze staré adresy znovu.',
  draftFailed:
    'Rozepsaná faktura se do prohlížeče nevešla. Smaž na invoo.cz faktury, které nepotřebuješ, a přenes ji znovu.',
};

export function refusalText(outcome: Extract<TransferOutcome, { result: 'refused' }>): string {
  if (outcome.reason === 'notMergeable') return outcome.message ?? NOTHING_CHANGED;
  return `${REFUSAL[outcome.reason]} ${NOTHING_CHANGED}`;
}

/** Said when this page itself failed at taking the data over; what it stored by then is not known. */
export const RECEIVING_FAILED =
  'Přenos se nepovedl, na téhle stránce nastala chyba. Na staré adrese ani v souboru se nic nesmazalo. Zkus to ' +
  'znovu: co už tu je, se nepřidá podruhé.';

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
  const { invoices, alreadyHere, renumbered, kept, marked, profile, withoutLogo } = report;
  const parts: ResultPart[] = [];
  const say = (applies: boolean, text: string, entries?: string[]) => {
    if (applies) parts.push(entries ? { text, entries } : { text });
  };
  const others: Partial<Record<typeof draft, string>> = {
    stored: 'rozepsaná faktura je',
    finished: 'rozepsaná faktura už je uložená',
  };
  const stays = source === 'file' ? 'v souboru' : 'na staré adrese';
  say(
    true,
    `Hotovo, ${invoices > 0 ? czechPlural(invoices, FROM[source]) : (others[draft] ?? 'uložené údaje jsou')} na invoo.cz.`,
  );
  say(alreadyHere > 0, `${czechPlural(alreadyHere, ALREADY_HERE)}.`);
  say(
    renumbered.length > 0,
    'Tahle čísla už má na invoo.cz jiná faktura, proto mají přenesené za číslem označení:',
    renumbered.map(({ to }) => to),
  );
  say(
    renumbered.length > 0,
    'Zákazník má každou z nich pod původním číslem, bez označení. Porovnej obě faktury se stejným číslem, a pokud ' +
      'platí obě, dej té přenesené v úpravě vlastní číslo a pošli ji zákazníkovi znovu.',
  );
  say(
    kept.length > 0,
    `Tyhle faktury už na invoo.cz byly, ale ${stays} jsou jiné. Zůstaly tak, jak jsou na invoo.cz:`,
    kept.map(({ number, from }) => (number === from ? number : `${number} (${stays} ${from})`)),
  );
  say(
    kept.length > 0,
    source === 'file'
      ? 'Jejich druhá podoba zůstala v souboru a další přenos ji nepřidá. Soubor si nech.'
      : 'Jejich druhá podoba zůstala na staré adrese a další přenos ji nepřidá. Chceš-li ji mít, klikni tam na ' +
          'Stáhnout zálohu a soubor si nech.',
  );
  say(
    marked.length > 0,
    `Tyhle faktury mají ${stays} označení, které tu chybí. Tady zůstaly, jak byly. Pokud to označení platí, ` +
      'nastav ho u nich na invoo.cz taky:',
    marked.map(({ number, marks }) => `${number} (${marks.map((mark) => MARK[mark]).join(', ')})`),
  );
  say(withoutLogo.length > 0, 'Tyhle faktury tu nemají logo, Invoo jich víc než 20 různých nepojme:', [...withoutLogo]);
  say(
    withoutLogo.length > 0,
    `Faktury jsou v pořádku, chybí jim jen logo; potřebuješ-li ho, nech si ${
      source === 'file' ? 'ten soubor' : 'zálohu ze staré adresy (tam tlačítko Stáhnout zálohu)'
    }.`,
  );
  say(profile === 'kept', 'Tvoje údaje v Nastavení zůstaly ty z invoo.cz.');
  say(draft === 'stored' && invoices > 0, 'Rozepsaná faktura je tu taky, pokračuj v ní přes Nová faktura.');
  say(
    draft === 'kept',
    'Rozepsaná faktura zůstala na staré adrese, protože tady máš rozepsanou jinou. Ulož ji přes Nová faktura a potom ' +
      'přenes faktury znovu. Nic se nezdvojí.',
  );
  say(
    draft === 'failed',
    'Rozepsaná faktura se sem už nevešla a zůstala na staré adrese. Smaž faktury, které nepotřebuješ, a přenes je znovu.',
  );
  say(linked, 'Až Invoo otevřeš, uloží se přidané faktury i do připojeného souboru nebo na Google Disk.');
  say(wasLinked && !linked, 'Na staré adrese byl připojený soubor nebo Google Disk. Tady ho připojíš v Nastavení.');
  return parts;
}
