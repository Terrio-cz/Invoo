import type { KeyboardEvent } from 'react';

/** A place of the sentence that is being filled: the tray under it shows what belongs to it. */
export type Blank = 'customer' | 'due' | 'done' | `item:${string}`;

/** The place of the sentence whose tray holds this field; null for one elsewhere. */
export function blankOf(targetId: string): Blank | null {
  if (targetId.startsWith('c-')) return 'customer';
  if (targetId === 'f-due' || targetId === 'say-due') return 'due';
  const item = /^i-(?:desc|price|qty|unit|vat|discount)-(.+)$/.exec(targetId)?.[1];
  return item ? `item:${item}` : null;
}

/** The field of the sentence that a tray belongs to, the last one where a place has two. */
export function anchorOf(blank: Blank): string | null {
  if (blank === 'done') return null;
  if (blank === 'customer') return 'c-name';
  if (blank === 'due') return 'say-due';
  return `i-desc-${blank.slice('item:'.length)}`;
}

/** What the Tab key can stop at inside the element. */
const tabStops = (root: Element | null) =>
  [...(root?.querySelectorAll<HTMLElement>('input, select, textarea, button, a[href]') ?? [])].filter(
    (element) => !element.matches(':disabled') && element.getClientRects().length > 0,
  );

/**
 * Where Tab goes from `target` so that the keyboard reaches a tray before the next field of the sentence replaces it;
 * undefined where the order of the page is right.
 */
export function tabTarget<T extends { id: string }>(
  anchor: string | null,
  target: T,
  tray: readonly T[],
  sentence: readonly T[],
  back: boolean,
): T | undefined {
  // A tray that belongs to no field stands in the order of the page.
  if (anchor === null) return undefined;
  if (target.id === anchor && !back) return tray[0];
  if (target === tray[0] && back) return sentence.find((element) => element.id === anchor);
  if (target === tray.at(-1) && !back) return sentence[sentence.findIndex((element) => element.id === anchor) + 1];
  return undefined;
}

/**
 * The tray follows the field with the focus, so in the order of the page the next field of the sentence would replace
 * it before the keyboard reached it: Tab goes from the field through its tray and only then on.
 */
export function tabThroughTray(event: KeyboardEvent<HTMLFormElement>, blank: Blank): void {
  if (event.key !== 'Tab') return;
  const form = event.currentTarget;
  const next = tabTarget(
    anchorOf(blank),
    event.target as HTMLElement,
    tabStops(form.querySelector('.tray')),
    tabStops(form.querySelector('.say')),
    event.shiftKey,
  );
  if (!next) return;
  event.preventDefault();
  next.focus();
}
