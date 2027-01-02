import type { AresCompany } from '../czech/aresCompany';
import type { AresFailure, AresResult } from '../czech/aresClient';
import { isValidIco } from '../czech/ico';
import { formatCzechDate } from '../domain/dates';
import type { Party } from '../domain/invoice';

export interface AresLookupState {
  status: 'idle' | 'loading' | 'done' | 'failed';
  /** Czech, shown and announced; empty when idle. */
  message: string;
}

/** The form a lookup fills in. */
export interface AresForm {
  /** False when the form hides the DIČ field, so the message does not ask for it. */
  showsDic: boolean;
  fill: (party: Party) => void;
}

export interface AresLookupStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => AresLookupState;
  /** Looks the IČO up and fills in the form; does nothing while a lookup is running. */
  start: (ico: string, form: AresForm) => void;
  /** Drops a running lookup and its message. */
  reset: () => void;
}

export type AresRequest = (ico: string, signal: AbortSignal) => Promise<AresResult>;

export const ARES_NOTE = 'Z registru firem (ARES). Odešle se tam jen IČO.';

const IDLE: AresLookupState = { status: 'idle', message: '' };

const FAILURES: Record<Exclude<AresFailure, 'cancelled'>, string> = {
  invalidIco: 'Tohle IČO nesedí, zkontroluj číslice. Nic se neodeslalo.',
  notFound: 'Tohle IČO v registru firem není.',
  offline: 'Nejde internet. Vyplň údaje ručně, nebo to zkus později.',
  timeout: 'Registr firem neodpověděl. Zkus to znovu.',
  unavailable: 'Registr firem teď nefunguje. Zkus to později, nebo údaje vyplň ručně.',
  invalidResponse: 'Údaje z registru nejde použít. Vyplň je ručně.',
};

function addressNote(company: AresCompany): string | null {
  // Said in place of the missing parts: the town may be in the street field, and adding it again would double it.
  if (company.addressUnsplit) return 'Zkontroluj ještě pole Ulice a číslo.';
  const missing: string[] = [];
  if (!company.street) missing.push('ulice');
  if (!company.zip) missing.push('PSČ');
  if (!company.city) missing.push('město');
  if (missing.length === 0) return null;
  if (missing.length === 3) return 'Adresa v registru není, doplň ji.';
  return `V adrese chybí ${missing.join(' a ')}, doplň ji.`;
}

function doneMessage(company: AresCompany, showsDic: boolean): string {
  const parts = ['Hotovo, údaje jsou vyplněné. Zkontroluj je.'];
  if (!company.dic && showsDic) parts.push('DIČ v registru není, případně ho doplň.');
  const address = addressNote(company);
  if (address) parts.push(address);
  // Said even when the DIČ is hidden: it is filled in anyway and the form can show it later, without a new lookup.
  if (company.vatRegistrationEnded) parts.push('Pozor, registrace k DPH podle registru zanikla.');
  if (company.endedOn) parts.push(`Pozor, firma podle registru zanikla ${formatCzechDate(company.endedOn)}.`);
  return parts.join(' ');
}

export function createAresLookup(request: AresRequest): AresLookupStore {
  const listeners = new Set<() => void>();
  let state = IDLE;
  let running: AbortController | null = null;

  function setState(next: AresLookupState): void {
    if (next === state) return;
    state = next;
    listeners.forEach((listener) => listener());
  }

  const fail = (message: string) => setState({ status: 'failed', message });

  async function run(ico: string, form: AresForm): Promise<void> {
    const own = new AbortController();
    running = own;
    setState({ status: 'loading', message: 'Hledám v ARES…' });
    const result = await request(ico, own.signal);
    // Reset meanwhile: what the user did since is newer than this answer, even if the request ignored the abort.
    if (running !== own) return;
    running = null;
    if (result.kind === 'found') {
      const { name, street, city, zip, ico: foundIco, dic } = result.company;
      form.fill({ name, street, city, zip, ico: foundIco, dic });
      setState({ status: 'done', message: doneMessage(result.company, form.showsDic) });
    } else if (result.kind === 'cancelled') {
      setState(IDLE);
    } else {
      fail(FAILURES[result.kind]);
    }
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => state,
    start(ico, form) {
      if (running) return;
      if (!ico.trim()) fail('Zadej IČO.');
      else if (!isValidIco(ico)) fail(FAILURES.invalidIco);
      else void run(ico, form);
    },
    reset() {
      running?.abort();
      running = null;
      setState(IDLE);
    },
  };
}
