import { backupFileName, downloadText } from '../storage/backupFile';
import { indexedDbRecords, type ReplacedCopy } from '../storage/linkedFileRecords';
import { leftAside, readOldData, readStoredTexts, sourceText } from '../storage/oldAddressData';
import { openStorage } from '../storage/openStorage';
import { isBlank } from '../storage/syncDecision';
import { syncMarker } from '../storage/syncMarker';
import { todayIso } from '../ui/clock';
import { olderTabFileName } from '../ui/olderTabNotice';
import { newAddress, routeHash } from './addresses';
import { RECEIVER_PAGE } from './receiverPage';
import { element, paragraph } from './element';
import {
  ASIDE_BUTTON,
  ASIDE_NOTE,
  ONLY_ASIDE,
  senderReport,
  STORAGE_BLOCKED_HERE,
  storedText,
  type AsideKind,
} from './moveTexts';
import { TransferSender, type SenderState } from './transferSender';

const DATABASE = 'invoo';
/** Some browsers never answer the first question about IndexedDB. */
const DATABASE_PATIENCE_MS = 2_000;

const { storage, persistent } = openStorage(() => window.localStorage);
const { search, hash } = window.location;
const target = (page: '' | typeof RECEIVER_PAGE) => newAddress(page, search, hash);
const isLinked = () => syncMarker(storage).read() !== null;

/** The version a conflict choice replaced. Opening the database would create it, so it is opened only when it is there. */
async function readReplaced(): Promise<ReplacedCopy | null> {
  try {
    const databases = await window.indexedDB.databases();
    if (!databases.some(({ name }) => name === DATABASE)) return null;
    return await indexedDbRecords(() => window.indexedDB).readReplaced();
  } catch {
    return null;
  }
}

function withPatience<T>(answer: Promise<T | null>): Promise<T | null> {
  return Promise.race([answer, new Promise<null>((resolve) => setTimeout(() => resolve(null), DATABASE_PATIENCE_MS))]);
}

const offered: AsideKind[] = [];
let answer: SenderState = 'idle';

/** Said again when another file is offered after the answer: the advice on the old icon depends on it. */
function showAnswer(): void {
  if (answer === 'idle') return;
  const { text, advice } = senderReport(answer, offered);
  element('status', HTMLDivElement).replaceChildren(paragraph(text));
  element('after', HTMLElement).hidden = !advice;
  element('after-linked', HTMLLIElement).hidden = !isLinked();
}

function offerAside(kind: AsideKind, text: string, fileName: string, type?: string): void {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button';
  button.textContent = ASIDE_BUTTON[kind];
  button.addEventListener('click', () => downloadText(text, fileName, type));
  const entry = document.createElement('li');
  entry.append(button, paragraph(ASIDE_NOTE[kind]));
  element('aside', HTMLUListElement).append(entry);
  element('aside-section', HTMLElement).hidden = false;
  offered.push(kind);
  showAnswer();
}

/** The ways to take the data along, for data that is there. */
function offerTransfer(content: ReturnType<typeof readOldData>, source: string | null, byFile: boolean): void {
  const moveSection = element('move-section', HTMLElement);
  const move = element('move', HTMLButtonElement);
  const fileSection = element('file-section', HTMLElement);
  const download = element('download', HTMLButtonElement);
  const fileIntro = element('file-intro', HTMLParagraphElement);
  const sendable = content.state === 'ok' || content.state === 'newer';

  const sender = new TransferSender(
    {
      open: () => window.open(target(RECEIVER_PAGE), '_blank'),
      listen: (handler) => {
        window.addEventListener('message', handler);
        return () => window.removeEventListener('message', handler);
      },
      read: () => ({ texts: readStoredTexts(storage), linked: isLinked() }),
      everySecond: (run) => {
        const timer = setInterval(run, 1_000);
        return () => clearInterval(timer);
      },
    },
    (state: SenderState) => {
      answer = state;
      showAnswer();
    },
  );
  move.addEventListener('click', () => sender.start());
  moveSection.hidden = !sendable;

  // The raw text: what this page cannot read, a newer invoo.cz may.
  download.addEventListener('click', () => {
    const today = todayIso();
    const fileName = sendable ? backupFileName(today) : `invoo-puvodni-data-${today}.json`;
    downloadText(sourceText(readStoredTexts(storage)) ?? source ?? '', fileName);
  });
  fileSection.hidden = source === null;
  element('after-backup', HTMLSpanElement).hidden = source === null;
  element('draft-note', HTMLParagraphElement).hidden = content.draft === null;
  if (!sendable || byFile) {
    download.classList.add('button--primary');
    move.classList.remove('button--primary');
    fileIntro.hidden = true;
  }
  if (!sendable) download.textContent = 'Stáhnout data';
  if (byFile) {
    element('content', HTMLDivElement).after(fileSection);
    fileSection.after(moveSection);
    element('move-intro', HTMLParagraphElement).hidden = false;
  }
}

async function start(): Promise<void> {
  // A hash that is no page of the app may be a return from Google with an access token in it.
  if (hash !== '' && routeHash(hash) === '') history.replaceState(null, '', window.location.pathname);
  element('open', HTMLAnchorElement).href = target('');
  element('receiver', HTMLAnchorElement).href = target(RECEIVER_PAGE);
  const stored = element('stored', HTMLParagraphElement);
  const content = element('content', HTMLDivElement);
  if (!persistent) {
    stored.textContent = STORAGE_BLOCKED_HERE;
    element('move-section', HTMLElement).hidden = true;
    content.hidden = false;
    return;
  }

  const texts = readStoredTexts(storage);
  const source = sourceText(texts);
  const old = readOldData(texts);
  // Unreadable data is offered by the main button already.
  const aside = leftAside(storage).filter(({ text }) => old.state !== 'unreadable' || text !== source);
  const replaced = withPatience(readReplaced());
  if (old.state === 'empty' && aside.length === 0 && (await replaced) === null) {
    window.location.replace(target(''));
    return;
  }

  const today = todayIso();
  aside.forEach(({ kind, text }, i) => {
    if (kind === 'draft') offerAside(kind, text, `invoo-rozepsana-faktura-${today}.txt`, 'text/plain');
    else if (kind === 'olderTab') offerAside(kind, text, olderTabFileName(today));
    else offerAside(kind, text, `invoo-puvodni-data-${today}-${i + 1}.json`);
  });
  if (old.state === 'empty') {
    stored.textContent = ONLY_ASIDE;
    element('move-section', HTMLElement).hidden = true;
  } else {
    // A file of no data would help nobody: there is only an unsaved invoice.
    const forFile = old.state === 'ok' && isBlank(old.data) ? null : source;
    // An icon on an iPhone keeps its storage for itself, and a window opened from it may have another one.
    const isIphoneIcon = 'standalone' in navigator && navigator.standalone === true;
    const byFile = isIphoneIcon && forFile !== null;
    stored.textContent = storedText(old, byFile);
    offerTransfer(old, forFile, byFile);
  }
  content.hidden = false;
  const copy = await replaced;
  if (copy !== null) offerAside('replaced', copy.text, `invoo-nahrazena-verze-${copy.at.slice(0, 10)}.json`);
}

void start();
