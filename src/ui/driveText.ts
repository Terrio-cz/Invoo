import { formatCzechDate } from '../domain/dates';
import { invoiceTotals } from '../domain/invoiceTotals';
import { formatCzk } from '../domain/money';
import type { AppData } from '../storage/appData';
import type { ConnectOutcome, DriveConnectionState } from '../storage/driveConnection';
import type { LinkedFileSnapshot, LinkState } from '../storage/linkedFileState';
import type { ChoiceOutcome, VersionSource } from '../storage/syncChoice';
import { isBlank } from '../storage/syncDecision';
import { lastVersionDiff } from '../storage/versionDiff';
import { documentCount } from './czechPlural';
import { creditNumbers, dayOf, lastInvoice, someNumbers, timeOf } from './linkedFileText';

// These texts are for people who never heard of synchronization, files or versions: they name only invoices, this
// device and Google Drive.

export const DRIVE_OFFER =
  'Přihlásíš se ke Googlu a faktury se pak ukládají samy. Najdeš je i na jiném počítači nebo v telefonu.';
export const DRIVE_CONNECT = 'Zálohovat na Google Disk';
export const DRIVE_FINISHING = 'Připojuju Google Disk…';
export const DRIVE_DISCONNECTED =
  'Odpojeno. Faktury zůstaly tady i na Disku. Přístup zrušíš úplně ve svém účtu Google.';
export const DRIVE_NOT_DISCONNECTED =
  'Prohlížeč teď nedovolil odpojení dokončit. Na Google Disk už nic neposílám, zkus to prosím znovu.';
export const DRIVE_DISCONNECTING = 'Odpojuju Google Disk…';
export const NO_NEWER_VERSION = 'Novější Invoo se teď nepodařilo načíst. Zkus to za chvíli znovu.';
export const SAVE_FIRST = 'Nejdřív dokonči nebo zruš, co máš rozdělané, a pak to zkus znovu.';
export const DRIVE_LOADED = 'Načetl jsem novější faktury z Google Disku.';
export const DRIVE_FORGOTTEN = 'Prohlížeč zapomněl, kam se mají faktury ukládat. Připoj to prosím znovu.';

const OFFLINE = 'Jsi bez internetu. Faktury jsou uložené tady a na Disk je pošlu, až se připojíš.';

export interface DriveView extends Pick<LinkedFileSnapshot, 'link' | 'savedAt' | 'email'> {
  state: DriveConnectionState;
  online: boolean;
}

function problemText({ problem }: LinkState & { kind: 'problem' }): string {
  switch (problem) {
    case 'offline':
      return OFFLINE;
    case 'full':
      return 'Na Google Disku už není místo. Faktury jsou uložené tady. Uvolni místo a uložím je.';
    case 'missing':
      return 'Faktury na Google Disku někdo smazal. Tady je pořád máš.';
    case 'empty':
    case 'invalid':
      return 'Faktury na Google Disku se poškodily a nejdou přečíst. Tady je pořád máš.';
    case 'newer':
      return 'Faktury na Google Disku uložilo novější Invoo. Načti novou verzi a uvidíš je i tady.';
    case 'tooLarge':
      return 'Faktury na Google Disku jsou moc velké a nejdou načíst. Tady je pořád máš.';
    case 'unreadable':
    case 'write':
      return 'Google Disk teď neodpovídá. Faktury jsou uložené tady, zkusím to za chvíli znovu.';
  }
}

function questionText(link: LinkState & { kind: 'conflict' }): string {
  if (isBlank(link.file)) return 'Na Google Disku žádné faktury nejsou, tady ano. Co chceš nechat?';
  if (isBlank(link.local)) return 'Tady žádné faktury nejsou, na Google Disku ano. Co chceš nechat?';
  const { onlyLocal, onlyFile, changedInvoices } = lastVersionDiff(link.local, link.file);
  const [here, there] = [onlyLocal.length + changedInvoices.length, onlyFile.length + changedInvoices.length];
  if (here + there === 0) return 'Na Google Disku jsou jiné údaje než tady. Které chceš nechat?';
  const question = 'Na Google Disku jsou jiné faktury než tady. Které chceš nechat?';
  // With one side holding all of the other, the choice offered first takes nothing away.
  return here > 0 && there > 0 ? `${question} Ty druhé z Invoo zmizí, ale stáhnu ti je sem do zařízení.` : question;
}

/** How it is with the invoices on the connected Google Drive, in one or two sentences. */
export function driveText({ link, savedAt, email, state, online }: DriveView): string {
  if (state.phase === 'disconnecting') return DRIVE_DISCONNECTING;
  if (state.phase !== 'idle') return DRIVE_FINISHING;
  if (state.other) {
    const signedIn = state.other.signedIn === null ? '' : ` (${state.other.signedIn})`;
    const linked = state.other.linked === null ? 'v jiném účtu' : `v účtu ${state.other.linked}`;
    return `Tohle je jiný účet Google${signedIn}. Faktury máš ${linked}.`;
  }
  switch (link.kind) {
    case 'saved': {
      const parts = ['Tvoje faktury se samy ukládají na tvůj Google Disk.'];
      if (savedAt !== null) parts.push(`Naposledy uloženo ${dayOf(savedAt)} v ${timeOf(savedAt)}.`);
      if (email !== null) parts.push(`Účet ${email}.`);
      return parts.join(' ');
    }
    case 'starting':
      return 'Dívám se na Google Disk…';
    case 'saving':
      return 'Ukládám faktury na Google Disk…';
    case 'waiting':
      return 'Na Google Disku jsou novější faktury. Načtu je, jakmile dokončíš, co máš rozepsané, tady nebo v jiné záložce.';
    case 'permission':
      if (!online) return OFFLINE;
      return state.needsUser
        ? 'Google chce, aby ses znovu přihlásil. Faktury zatím ukládám jen tady.'
        : 'Faktury jsou uložené tady, na Disk je pošlu za chvíli.';
    case 'paused':
      return link.gone
        ? 'Faktury z tohohle prohlížeče zmizely, proto teď na Google Disk nic neukládám. Obnov stránku a načtu je z Disku.'
        : 'Na Google Disk teď neukládám. Nejdřív vyřeš upozornění na ukládání v prohlížeči.';
    case 'conflict':
      return questionText(link);
    case 'problem':
      return problemText(link);
    case 'unavailable':
      return 'Prohlížeč teď nepustil Invoo ke Google Disku. Faktury zatím ukládám jen tady.';
    case 'forgotten':
      return DRIVE_FORGOTTEN;
    case 'off':
      return DRIVE_OFFER;
  }
}

/** The states said on every page, because only the user can help. Being offline or waiting is none of them. */
export function isDriveNoticed({ link, state }: Pick<DriveView, 'link' | 'state'>): boolean {
  if (state.phase !== 'idle') return false;
  if (state.other) return true;
  if (link.kind === 'permission') return state.needsUser;
  if (link.kind === 'problem') return link.problem !== 'offline';
  if (link.kind === 'paused') return link.gone;
  return link.kind === 'conflict' || link.kind === 'waiting' || link.kind === 'unavailable';
}

/** What to say after a sign-in or a connection; null when the page shows it, or is being left. */
export function connectText(
  outcome: ConnectOutcome,
  view: Pick<LinkedFileSnapshot, 'link' | 'place'> & Pick<DriveView, 'state'>,
): string | null {
  switch (outcome) {
    case 'connected':
      return 'Hotovo. Faktury se teď samy ukládají na tvůj Google Disk.';
    case 'cancelled':
      return 'Google Disk se nepřipojil. Nic se nezměnilo.';
    case 'held':
      return SAVE_FIRST;
    case 'notStored':
      return 'Prohlížeč teď nic neukládá. Nejdřív vyřeš upozornění na ukládání a pak to zkus znovu.';
    case 'offline':
      return 'Jsi bez internetu. Zkus to, až se připojíš.';
    case 'full':
      return 'Na Google Disku už není místo. Uvolni ho a zkus to znovu.';
    case 'failed':
      return 'Google Disk teď neodpovídá. Nic se nezměnilo, zkus to za chvíli znovu.';
    case 'unknown':
      return 'Přihlášení ke Googlu se tady nedokončilo. Zkus to prosím znovu v tomhle okně.';
    case 'unsettled':
      if (view.place !== 'drive') return 'Prohlížeč nedovolil Invoo zapamatovat si Google Disk, proto se nepřipojil.';
      // Nothing is saved there until the user answers: "connected" alone would read as done.
      if (view.link.kind === 'conflict') return 'Google Disk je připojený. Ještě vyber, které faktury chceš nechat.';
      return isDriveNoticed(view) ? null : 'Google Disk je připojený. Faktury tam pošlu, jakmile to půjde.';
    case 'left':
    case 'otherAccount':
      return null;
  }
}

/** "3 faktury, poslední 2026-09-003 z 02. 09. 2026" */
export function invoicesSummary({ invoices }: AppData): string {
  const last = lastInvoice(invoices);
  if (!last) return 'žádné faktury';
  return `${documentCount(invoices)}, poslední ${last.number} z ${formatCzechDate(last.issueDate)}`;
}

/**
 * What tells the two sides apart where they hold an invoice under one number with another content, as "Faktura 003
 * je tu pro Novák s.r.o. na 8 000,00 Kč. Liší se i 004, 005." for the side kept; empty when no invoice differs. Where
 * the customer and the total are the same on both sides, the time it was saved is what is left to tell.
 */
export function changedOnSide(kept: VersionSource, local: AppData, onDrive: AppData): string {
  const [number, ...others] = lastVersionDiff(local, onDrive).changedInvoices;
  const id = local.invoices.find((invoice) => invoice.number === number)?.id;
  const [here, there] = [local, onDrive].map(({ invoices }) => invoices.find((invoice) => invoice.id === id));
  const [shown, other] = kept === 'browser' ? [here, there] : [there, here];
  if (!shown || !other) return '';
  const what = (invoice: typeof shown) =>
    `pro ${invoice.customer.name.trim() || 'odběratele bez názvu'} na ${formatCzk(invoiceTotals(invoice).totalCents)}`;
  // Invoices from before the time was kept have none.
  const timed = what(shown) === what(other) && !Number.isNaN(Date.parse(shown.savedAt));
  const [kind, savedWord] = shown.creditOf ? ['Dobropis', 'uložený'] : ['Faktura', 'uložená'];
  const saved = timed ? `, ${savedWord} ${dayOf(shown.savedAt)} v ${timeOf(shown.savedAt)}` : '';
  const one = `${kind} ${shown.number} je tu ${what(shown)}${saved}.`;
  return others.length > 0 ? `${one} Liší se i ${someNumbers(others)}.` : one;
}

/**
 * What choosing this side takes away, as "Zmizí 2 faktury: 001, 002. Přepíše se faktura 003 z Google Disku." An
 * invoice both sides hold under one number with another content is lost on the side not chosen just the same.
 */
export function choiceLoss(kept: VersionSource, local: AppData, onDrive: AppData): string {
  const { onlyLocal, onlyFile, changedInvoices: changed } = lastVersionDiff(local, onDrive);
  const lost = kept === 'file' ? onlyLocal : onlyFile;
  const from = kept === 'file' ? 'z tohohle zařízení' : 'z Google Disku';
  const [one] = changed;
  const credits = creditNumbers(local, onDrive);
  const lostSide = (kept === 'file' ? local : onDrive).invoices;
  const gone = lost.map((number) => lostSide.find((invoice) => invoice.number === number) ?? { creditOf: undefined });
  const changedCredits = changed.filter((number) => credits.has(number)).length;
  const single = changedCredits > 0 ? 'dobropis' : 'faktura';
  const several =
    changedCredits === 0 ? 'faktury' : changedCredits === changed.length ? 'dobropisy' : 'faktury a dobropisy';
  const parts = [
    lost.length > 0 && `Zmizí ${documentCount(gone)}: ${someNumbers(lost)}.`,
    changed.length === 1 && `Přepíše se ${single} ${one} ${from}.`,
    changed.length > 1 && `Přepíšou se ${several} ${from}: ${someNumbers(changed)}.`,
  ].filter((part) => part !== false);
  return parts.length > 0 ? parts.join(' ') : 'Žádná faktura nezmizí.';
}

/** What else the two choices differ in, as "tvoje údaje; loga"; empty when nothing the user would know. */
export function driveDifference(local: AppData, onDrive: AppData): string {
  const diff = lastVersionDiff(local, onDrive);
  const parts = [
    diff.supplier && 'tvoje údaje',
    diff.customers && 'uložení odběratelé',
    diff.items && 'uložené položky',
    diff.logos && 'loga',
  ].filter((part) => part !== false);
  return parts.join('; ');
}

/** Said after the user chose. The download may be blocked, so it names the copy kept here too. */
export function driveChoiceText(outcome: ChoiceOutcome, choice: VersionSource): string {
  switch (outcome.result) {
    case 'applied': {
      const done = choice === 'browser' ? 'Platí faktury z tohohle zařízení.' : 'Platí faktury z Google Disku.';
      return outcome.kept ? `${done} Ty druhé se stahují a najdeš je i v nastavení.` : done;
    }
    case 'changed':
      return 'Faktury se mezitím změnily, nic jsem nepřepsal. Podívej se na ně znovu.';
    case 'held':
      return 'Nejdřív dokonči, co máš rozepsané, tady nebo v jiné záložce, a pak to zkus znovu.';
    case 'notKept':
      return 'Ty druhé faktury se nepodařilo uschovat, proto jsem nic nepřepsal. Zkus to za chvíli znovu.';
    case 'failed':
      return 'Nepodařilo se to dokončit. Zkus to za chvíli znovu.';
  }
}

/** The file the invoices that were not chosen are offered as. */
export function driveVersionFileName(source: VersionSource, today: string): string {
  return source === 'browser'
    ? `invoo-faktury-z-tohohle-zarizeni-${today}.json`
    : `invoo-faktury-z-google-disku-${today}.json`;
}
