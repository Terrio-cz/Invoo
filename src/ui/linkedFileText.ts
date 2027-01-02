import { formatCzechDate, toIsoDate } from '../domain/dates';
import type { AppData } from '../storage/appData';
import type { FileAccessSupport } from '../storage/fileSystemAccess';
import type { LinkPlace, LinkState } from '../storage/linkedFileState';
import type { ChoiceOutcome, VersionSource } from '../storage/syncChoice';
import { isBlank } from '../storage/syncDecision';
import { versionDiff } from '../storage/versionDiff';
import { CUSTOMERS, czechPlural, documentCount, ITEMS } from './czechPlural';

const OFF =
  'Připoj si soubor a Invoo do něj bude data samo ukládat. Když ho dáš do složky, kterou synchronizuje OneDrive, ' +
  'Google Drive nebo Dropbox, máš stejná data i na druhém počítači.';

const SUPPORT: Record<FileAccessSupport, string> = {
  ok: OFF,
  insecure: 'Ukládání do souboru funguje jen na zabezpečené adrese (https).',
  embedded: 'Ukládání do souboru nefunguje ve vložené stránce. Otevři Invoo v samostatné kartě.',
  unsupported:
    'Tenhle prohlížeč neumí ukládat přímo do souboru. Jde to v Chromu nebo Edgi na počítači. Tady si dál stahuj ' +
    'zálohu ručně.',
};

export const supportText = (support: FileAccessSupport): string => SUPPORT[support];

/** "02. 09. 2026" of an ISO date and time, in the local time zone. */
export function dayOf(isoTime: string): string {
  return formatCzechDate(toIsoDate(new Date(isoTime)));
}

export function timeOf(isoTime: string): string {
  const date = new Date(isoTime);
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
}

const NAMED = 3;

/** "001, 002, 003 a další 2" */
export function someNumbers(numbers: string[]): string {
  const named = numbers.slice(0, NAMED).join(', ');
  return numbers.length > NAMED ? `${named} a další ${numbers.length - NAMED}` : named;
}

function conflictText(link: LinkState & { kind: 'conflict' }): string {
  const { name } = link;
  if (isBlank(link.file)) return `V souboru ${name} nejsou žádná data, tady ano. Vyber, co platí.`;
  if (isBlank(link.local)) return `Tady v prohlížeči nejsou žádná data, v souboru ${name} ano. Vyber, co platí.`;
  if (link.foreign) {
    return (
      `Soubor ${name} nenavazuje na data, která máš tady. Přepsal ho jiný počítač, který ještě neměl tvoje ` +
      'poslední změny, nebo ho něco nahradilo jinou verzí. Vyber, co platí.'
    );
  }
  return `Soubor ${name} se změnil jinde a tady máš taky změny. Vyber, co platí. Druhou verzi ti předtím stáhnu.`;
}

function problemText({ name, problem }: LinkState & { kind: 'problem' }): string {
  switch (problem) {
    case 'missing':
      return `Soubor ${name} nejde najít. Možná se přesunul nebo smazal. Data v prohlížeči zůstala.`;
    case 'empty':
      return `Soubor ${name} je prázdný, možná se ještě nestáhl z cloudu. Nic jsem nepřepsal.`;
    case 'invalid':
      return `Soubor ${name} není platná záloha Invoo. Nic jsem nepřepsal.`;
    case 'newer':
      return `Soubor ${name} uložila novější verze Invoo. Obnov stránku, ať se načte.`;
    case 'tooLarge':
      return `Soubor ${name} je příliš velký (nejvýš 10 MB).`;
    case 'unreadable':
      return `Soubor ${name} teď nejde přečíst. Možná ho drží synchronizace. Data jsou v prohlížeči, zkusím to znovu.`;
    // Only Google Drive tells these two apart, with texts of its own (driveText.ts).
    case 'offline':
    case 'full':
    case 'write':
      return (
        `Do souboru ${name} se nepodařilo uložit. Možná ho drží synchronizace nebo je plný disk. Data jsou ` +
        'v prohlížeči, zkusím to znovu.'
      );
  }
}

/** The states said on every page: the file does not get the data, or waits with newer ones. */
export function isNoticed(link: LinkState): boolean {
  if (link.kind === 'unavailable') return link.linked;
  if (link.kind === 'paused') return link.gone;
  return ['permission', 'conflict', 'problem', 'waiting', 'forgotten'].includes(link.kind);
}

/** What is going on with the linked file; `support` matters while none is linked. */
export function linkText(link: LinkState, support: FileAccessSupport): string {
  switch (link.kind) {
    case 'off':
      return supportText(support);
    case 'starting':
      return link.name === null ? 'Zjišťuju, jestli je připojený soubor…' : `Kontroluju soubor ${link.name}…`;
    case 'saving':
      return `Ukládám do souboru ${link.name}…`;
    case 'saved':
      return link.savedAt === null
        ? `Připojený soubor: ${link.name}.`
        : `Připojený soubor: ${link.name}. Naposledy uloženo ${dayOf(link.savedAt)} v ${timeOf(link.savedAt)}.`;
    case 'waiting':
      return `V souboru ${link.name} jsou novější data. Načtu je, jakmile dokončíš, co máš rozepsané, tady nebo v jiné záložce.`;
    case 'paused':
      if (link.gone) {
        return (
          'Data z úložiště prohlížeče zmizela, proto teď do souboru neukládám. Co tu vidíš, se do prohlížeče vrátí ' +
          's první uloženou změnou; po obnovení stránky se načtou data ze souboru.'
        );
      }
      return 'Do souboru teď neukládám: nejdřív vyřeš upozornění na ukládání v prohlížeči.';
    case 'permission':
      return link.permission === 'denied'
        ? `Přístup k souboru ${link.name} je zakázaný. Povol ho v nastavení webu u adresního řádku. Zatím ukládám ` +
            'jen sem do prohlížeče.'
        : `Prohlížeč chce znovu povolit přístup k souboru ${link.name}. Zatím ukládám jen sem do prohlížeče.`;
    case 'conflict':
      return conflictText(link);
    case 'problem':
      return problemText(link);
    case 'forgotten':
      return 'Prohlížeč zapomněl připojený soubor. Připoj ho znovu.';
    case 'unavailable':
      return link.linked
        ? 'Prohlížeč teď nepustil Invoo k údajům o připojeném souboru. Zatím ukládám jen sem do prohlížeče.'
        : 'Prohlížeč si nedovolil soubor zapamatovat, proto ho nejde připojit. Zálohu si stáhni ručně.';
  }
}

/**
 * Where the data is stored, to be followed by what it is. `storing`: the browser storage takes this page's changes.
 * While the linked file is paused, the storage lost the data or does not hold what the page shows.
 */
export function storedWhere(link: LinkState, storing: boolean, place: LinkPlace | null = null): string {
  if (!storing) return 'Teď se nic neukládá';
  if (link.kind === 'paused') return 'V tomhle prohlížeči teď uložené nejsou';
  if (link.kind === 'saved') {
    const second = place === 'drive' ? 'na tvém Google Disku' : `v souboru ${link.name}`;
    return `Všechno je uložené v tomhle prohlížeči a ${second}`;
  }
  return link.kind === 'off' ? 'Všechno je uložené jen v tomhle prohlížeči' : 'Všechno je uložené v tomhle prohlížeči';
}

/** What clearing the browser data would do to the data, said after where it is stored. */
export function afterClearing(link: LinkState, storing: boolean, place: LinkPlace | null = null): string {
  // The storage does not hold what the page shows, so there is nothing in it to lose: the page is the only copy.
  if (!storing || link.kind === 'paused') return 'Stáhni si zálohu, než stránku zavřeš.';
  const onDrive = place === 'drive';
  if (link.kind === 'saved') {
    return `Když smažeš data prohlížeče, zůstanou ${onDrive ? 'na Google Disku' : 'v připojeném souboru'}.`;
  }
  if (!onDrive) return 'Když smažeš data prohlížeče, zmizí. Zálohuj si je do souboru.';
  return link.kind === 'saving'
    ? 'Právě se ukládají na Google Disk.'
    : 'Na Google Disk se teď neukládají. Když smažeš data prohlížeče, zmizí, co tam ještě není.';
}

/** Where an uploaded logo ends up; `drive`: Google Drive can be connected in this build. */
export function logoStays(drive: boolean): string {
  return drive
    ? 'Zůstane v tomto prohlížeči, v záloze a tam, kam se ti faktury ukládají: v připojeném souboru nebo na tvém Google Disku.'
    : 'Zůstane jen v tomto prohlížeči, v záloze a v připojeném souboru.';
}

/** The numbers under which either version holds a credit note. */
export function creditNumbers(...versions: AppData[]): ReadonlySet<string> {
  const credits = versions.flatMap(({ invoices }) => invoices.filter((invoice) => invoice.creditOf));
  return new Set(credits.map(({ number }) => number));
}

/** The invoice issued last, no credit note; of those issued on the same day the one with the highest number. */
export function lastInvoice(invoices: AppData['invoices']): AppData['invoices'][number] | null {
  const later = (a: AppData['invoices'][number], b: AppData['invoices'][number]) =>
    a.issueDate === b.issueDate
      ? a.number.localeCompare(b.number, 'cs', { numeric: true }) > 0
      : a.issueDate > b.issueDate;
  return invoices.reduce<AppData['invoices'][number] | null>(
    (best, invoice) => (!invoice.creditOf && (!best || later(invoice, best)) ? invoice : best),
    null,
  );
}

/** "3 faktury, 2 odběratelé, 5 položek, dodavatel Ukázka s.r.o., poslední faktura 2026-09-003 z 02. 09. 2026" */
export function versionSummary(data: AppData): string {
  const parts = [
    documentCount(data.invoices),
    czechPlural(data.customers.length, CUSTOMERS),
    czechPlural(data.items.length, ITEMS),
    data.supplier === null ? 'bez údajů dodavatele' : `dodavatel ${data.supplier.party.name || 'bez názvu'}`,
  ];
  const last = lastInvoice(data.invoices);
  if (last) parts.push(`poslední faktura ${last.number} z ${formatCzechDate(last.issueDate)}`);
  return parts.join(', ');
}

/** What the two versions of a conflict differ in: "změněná faktura 001; údaje dodavatele". */
export function versionDifference(local: AppData, file: AppData): string {
  const diff = versionDiff(local, file);
  const credits = creditNumbers(local, file);
  const named = (numbers: string[], one: string, more: string) =>
    numbers.length > 0 && `${numbers.length === 1 ? one : more} ${someNumbers(numbers)}`;
  const documents = (numbers: string[], invoice: [string, string], credit: [string, string]) => [
    named(
      numbers.filter((number) => !credits.has(number)),
      ...invoice,
    ),
    named(
      numbers.filter((number) => credits.has(number)),
      ...credit,
    ),
  ];
  const parts = [
    ...documents(
      diff.onlyLocal,
      ['faktura jen v prohlížeči', 'faktury jen v prohlížeči'],
      ['dobropis jen v prohlížeči', 'dobropisy jen v prohlížeči'],
    ),
    ...documents(
      diff.onlyFile,
      ['faktura jen v souboru', 'faktury jen v souboru'],
      ['dobropis jen v souboru', 'dobropisy jen v souboru'],
    ),
    ...documents(
      diff.changedInvoices,
      ['změněná faktura', 'změněné faktury'],
      ['změněný dobropis', 'změněné dobropisy'],
    ),
    diff.supplier && 'údaje dodavatele',
    diff.customers && 'uložení odběratelé',
    diff.items && 'uložené položky',
    diff.logos && 'loga',
  ].filter((part) => part !== false);
  return parts.length > 0 ? parts.join('; ') : 'pořadí faktur';
}

/** The file a version of the data is offered as. */
export function versionFileName(source: VersionSource, today: string): string {
  return source === 'browser' ? `invoo-verze-z-prohlizece-${today}.json` : `invoo-verze-ze-souboru-${today}.json`;
}

/** Said after a choice between two versions. The download may be blocked, so it names the copy kept here too. */
export function choiceText(outcome: ChoiceOutcome, choice: VersionSource): string {
  switch (outcome.result) {
    case 'applied': {
      const done = choice === 'browser' ? 'Platí data z prohlížeče.' : 'Platí data ze souboru.';
      return outcome.kept ? `${done} Druhá verze se stahuje a najdeš ji i v nastavení.` : done;
    }
    case 'changed':
      return 'Data se mezitím změnila, nic jsem nepřepsal. Podívej se na ně znovu.';
    case 'held':
      return 'Nejdřív dokonči, co máš rozepsané, tady nebo v jiné záložce, pak data ze souboru načtu.';
    case 'notKept':
      return 'Druhou verzi se nepodařilo uschovat, proto jsem nic nepřepsal. Stáhni si ji a zkus to znovu.';
    case 'failed':
      return 'Nepodařilo se to dokončit. Zkus to za chvíli znovu.';
  }
}
