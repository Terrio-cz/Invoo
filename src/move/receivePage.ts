import { readBackup } from '../storage/backupFile';
import { invoiceFingerprints } from '../storage/invoiceFingerprint';
import { readOldData, type OldData } from '../storage/oldAddressData';
import { openStorage } from '../storage/openStorage';
import { receiveTransfer, type TransferOutcome, type TransferRefusal } from '../storage/receiveTransfer';
import { appLink, oldAddress } from './addresses';
import { element, list, paragraph } from './element';
import { RECEIVING_FAILED, refusalText, resultParts, unreadableFileText, type TransferSource } from './moveTexts';
import { transferResult } from './transferMessage';
import { startReceiver } from './transferReceiver';
import type { PartnerWindow } from './transferSender';

const WAITING = 'Čekám na faktury ze staré adresy. Nech obě okna otevřená.';
const NOBODY_ANSWERS = 'Stará adresa se zatím neozvala. Zkus to znovu odtud:';
/** The old address answers at once; after this the other ways are shown too. */
const PATIENCE_MS = 10_000;

const status = element('status', HTMLDivElement);
const next = element('next', HTMLDivElement);
const show = element('show', HTMLAnchorElement);
const retry = element('retry', HTMLButtonElement);
const manual = element('manual', HTMLElement);
const fromOld = element('from-old', HTMLAnchorElement);
const file = element('file', HTMLInputElement);

const { storage, persistent } = openStorage(() => window.localStorage);
const { search, hash } = window.location;

/** The app itself says what to do with the data it cannot use. */
const SOLVED_IN_APP: readonly TransferRefusal[] = [
  'targetUnreadable',
  'noRoom',
  'notMergeable',
  'draftKept',
  'draftFailed',
];

/** The fingerprints need a pause; all the reading and writing then runs without one. */
async function receive(incoming: OldData): Promise<TransferOutcome> {
  return receiveTransfer(storage, persistent, incoming, await invoiceFingerprints(incoming.data));
}

function showOutcome(outcome: TransferOutcome, source: TransferSource, wasLinked: boolean): void {
  const stored = outcome.result === 'stored';
  if (stored) {
    status.replaceChildren(
      ...resultParts(outcome, source, wasLinked).flatMap(({ text, entries }) =>
        entries ? [paragraph(text), list(entries)] : [paragraph(text)],
      ),
    );
    show.href = appLink(search, hash, outcome.report.movedIds);
  } else {
    status.replaceChildren(paragraph(refusalText(outcome)));
  }
  const openApp = stored || SOLVED_IN_APP.includes(outcome.reason);
  show.textContent = stored ? 'Zobrazit faktury' : 'Otevřít Invoo';
  show.hidden = !openApp;
  retry.hidden = openApp;
  next.hidden = false;
  // The button above is the one to press now.
  fromOld.classList.remove('button--primary');
  manual.hidden = stored;
}

/** Instead of a result, when this page failed in a way nobody foresaw. */
function showFailure(): void {
  status.replaceChildren(paragraph(RECEIVING_FAILED));
  // One orange button: to try again.
  fromOld.classList.remove('button--primary');
  show.hidden = true;
  retry.hidden = false;
  next.hidden = false;
}

const embedded = window.top !== window.self;
const asked = startReceiver({
  opener: embedded ? null : (window.opener as PartnerWindow | null),
  listen: (handler) => {
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  },
  receive: async ({ texts, linked }) => {
    clearTimeout(patience);
    try {
      const outcome = await receive(readOldData(texts));
      showOutcome(outcome, 'oldAddress', linked);
      return transferResult(outcome);
    } catch (error) {
      showFailure();
      // The old address is told that the outcome is not known (transferReceiver.ts).
      throw error;
    }
  },
});
const patience = setTimeout(
  () => {
    if (asked) status.replaceChildren(paragraph(NOBODY_ANSWERS));
    manual.hidden = false;
  },
  asked ? PATIENCE_MS : 0,
);
if (asked) status.replaceChildren(paragraph(WAITING));

const refreshLink = () => (fromOld.href = oldAddress(hash, Date.now()));
refreshLink();
// The middle button opens it too.
for (const press of ['click', 'auxclick']) fromOld.addEventListener(press, refreshLink);
retry.addEventListener('click', () => window.location.reload());
file.addEventListener('change', () => {
  const chosen = file.files?.[0];
  // The same file can be chosen again after a failure.
  const again = () => (file.value = '');
  if (!chosen) return;
  void readBackup(chosen)
    .then(
      (data) =>
        receive({ state: 'ok', data, draft: null })
          .then((outcome) => showOutcome(outcome, 'file', false))
          .catch(showFailure),
      (error: unknown) => {
        next.hidden = true;
        const reason = error instanceof Error ? error.message : 'Soubor se nepodařilo přečíst.';
        status.replaceChildren(paragraph(unreadableFileText(reason)));
      },
    )
    .finally(again);
});
