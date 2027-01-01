import { useState } from 'react';
import { readStoredRecord, writeStoredRecord } from '../storage/storedJson';
import { own } from '../storage/untrustedJson';

const KEY = 'invoo.panel.';

/** Tells a stored value the panel can use from anything else. */
export type ChoiceCheck<T> = (value: unknown) => value is T;
export type ChoiceChecks<T> = { [K in keyof T]-?: ChoiceCheck<T[K]> };

export const isFlag: ChoiceCheck<boolean> = (value): value is boolean => typeof value === 'boolean';

export function isOneOf<T extends string | number>(allowed: readonly T[]): ChoiceCheck<T> {
  return (value): value is T => allowed.some((option) => option === value);
}

export function isWholeWithin(min: number, max: number): ChoiceCheck<number> {
  return (value): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/** What of the stored choice can be used: its own keys whose value passes the check. */
export function readPanelChoice<T extends object>(
  storage: Storage | null,
  panel: string,
  checks: ChoiceChecks<T>,
): Partial<T> {
  const stored = (storage && readStoredRecord(storage, KEY + panel)) ?? {};
  const choice: Partial<T> = {};
  for (const key of Object.keys(checks) as (keyof T & string)[]) {
    const value = own(stored, key);
    if (checks[key](value)) choice[key] = value;
  }
  return choice;
}

export function writePanelChoice(storage: Storage | null, panel: string, choice: object): void {
  if (storage) writeStoredRecord(storage, KEY + panel, choice);
}

/** sessionStorage; null where the browser refuses it. */
function tabStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * What the user picked in a panel, kept for as long as the tab: the page opens anew when the access to Google Drive is
 * renewed, and a period picked before that must still be there. Only the picks are kept, so what was left alone goes on
 * following the day. A browser that refuses the storage keeps them for the page alone.
 */
export function usePanelChoice<T extends object>(
  panel: string,
  checks: ChoiceChecks<T>,
): [Partial<T>, (change: Partial<T>) => void] {
  const [choice, setChoice] = useState(() => readPanelChoice(tabStorage(), panel, checks));
  const choose = (change: Partial<T>) => {
    const next = { ...choice, ...change };
    setChoice(next);
    writePanelChoice(tabStorage(), panel, next);
  };
  return [choice, choose];
}
