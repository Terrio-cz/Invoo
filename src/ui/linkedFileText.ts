import { formatCzechDate, toIsoDate } from '../domain/dates';
import type { AppData } from '../storage/appData';
import type { FileGaps } from '../storage/fileGaps';
import type { FileAccessSupport } from '../storage/fileSystemAccess';
import type { LinkState } from '../storage/linkedFileState';
import type { ChoiceOutcome, VersionSource } from '../storage/syncChoice';
import { isBlank } from '../storage/syncDecision';
import { versionDiff } from '../storage/versionDiff';
import { CUSTOMERS, czechPlural, INVOICES, ITEMS } from './czechPlural';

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

function timeOf(isoTime: string): string {
  const date = new Date(isoTime);
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
}

const NAMED = 3;

/** "001, 002, 003 a další 2" */
function someNumbers(numbers: string[]): string {
  const named = numbers.slice(0, NAMED).join(', ');
  return numbers.length > NAMED ? `${named} a další ${numbers.length - NAMED}` : named;
}

/** Why a file that alone changed was not loaded; after its first sentence the file is "v něm". */
function gapsText(name: string, { missing, different, other }: FileGaps): string {
  const lacks = `V souboru ${name} chybí faktury, které tady máš (${someNumbers(missing)}).`;
  if (different.length === 0 && !other) {
    return `${lacks} Smazal jsi je jinde, nebo soubor někdo přepsal? Vyber, co platí.`;
  }
  const where = missing.length > 0 ? 'v něm' : `v souboru ${name}`;
  const one = different.length === 1;
  const differs =
    `${one ? 'Faktura' : 'Faktury'} ${someNumbers(different)} ${one ? 'je' : 'jsou'} ${where} ` +
    `${one ? 'jiná nebo starší' : 'jiné nebo starší'} než tady.`;
  const first = missing.length + different.length === 0;
  const unsaved = first
    ? `V souboru ${name} nejsou všechny změny, které jsi tady uložil.`
    : 'Nejsou v něm ani další změny, které jsi tady uložil.';
  const sentences = [missing.length > 0 && lacks, different.length > 0 && differs, other && unsaved];
  return (
    `${sentences.filter((sentence) => sentence !== false).join(' ')} Nejspíš ho uložil jiný počítač dřív, ` +
    'než dostal tvoje poslední změny. Vyber, co platí.'
  );
}

function conflictText(link: LinkState & { kind: 'conflict' }): string {
  const { name } = link;
  if (isBlank(link.file)) return `V souboru ${name} nejsou žádná data, tady ano. Vyber, co platí.`;
  if (isBlank(link.local)) return `Tady v prohlížeči nejsou žádná data, v souboru ${name} ano. Vyber, co platí.`;
  if (link.gaps) return gapsText(name, link.gaps);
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
      return `V souboru ${link.name} jsou novější data. Načtu je, jakmile zavřeš rozepsanou úpravu, tady nebo v jiné záložce.`;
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
export function storedWhere(link: LinkState, storing: boolean): string {
  if (!storing) return 'Teď se nic neukládá';
  if (link.kind === 'paused') return 'V tomhle prohlížeči teď uložené nejsou';
  if (link.kind === 'saved') return `Všechno je uložené v tomhle prohlížeči a v souboru ${link.name}`;
  return link.kind === 'off' ? 'Všechno je uložené jen v tomhle prohlížeči' : 'Všechno je uložené v tomhle prohlížeči';
}

/** "3 faktury, 2 odběratelé, 5 položek, dodavatel Ukázka s.r.o., poslední faktura 2026-09-003 z 02. 09. 2026" */
export function versionSummary(data: AppData): string {
  const parts = [
    czechPlural(data.invoices.length, INVOICES),
    czechPlural(data.customers.length, CUSTOMERS),
    czechPlural(data.items.length, ITEMS),
    data.supplier === null ? 'bez údajů dodavatele' : `dodavatel ${data.supplier.party.name || 'bez názvu'}`,
  ];
  const last = data.invoices.reduce<AppData['invoices'][number] | null>(
    (best, invoice) => (!best || invoice.issueDate > best.issueDate ? invoice : best),
    null,
  );
  if (last) parts.push(`poslední faktura ${last.number} z ${formatCzechDate(last.issueDate)}`);
  return parts.join(', ');
}

/** What the two versions of a conflict differ in: "změněné faktury 001; údaje dodavatele". */
export function versionDifference(local: AppData, file: AppData): string {
  const diff = versionDiff(local, file);
  const parts = [
    diff.onlyLocal.length > 0 && `faktury jen v prohlížeči ${someNumbers(diff.onlyLocal)}`,
    diff.onlyFile.length > 0 && `faktury jen v souboru ${someNumbers(diff.onlyFile)}`,
    diff.changedInvoices.length > 0 && `změněné faktury ${someNumbers(diff.changedInvoices)}`,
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
      return 'Nejdřív ulož nebo zavři rozepsanou úpravu, tady nebo v jiné záložce, pak data ze souboru načtu.';
    case 'notKept':
      return 'Druhou verzi se nepodařilo uschovat, proto jsem nic nepřepsal. Stáhni si ji a zkus to znovu.';
    case 'failed':
      return 'Nepodařilo se to dokončit. Zkus to za chvíli znovu.';
  }
}
