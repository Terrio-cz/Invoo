import type { InvoiceItem } from '../domain/invoice';
import { filledItems } from '../domain/invoiceTotals';

/** The part of the drawn invoice that was clicked; `index` is the cell of the dates or the row of the items. */
export interface PaperPart {
  part: 'number' | 'customer' | 'supplier' | 'dates' | 'items' | 'totals' | 'pay';
  index: number;
}

const PARTS: [string, PaperPart['part'], string?][] = [
  ['.paper__number', 'number'],
  ['.paper__parties > div:last-child', 'customer'],
  ['.paper__parties', 'supplier'],
  ['.paper__meta', 'dates', '.paper__meta > div'],
  ['.paper__items', 'items', '.paper__items tbody tr'],
  ['.paper__totals', 'totals'],
  ['.paper__pay', 'pay'],
];

export function clickedPart(target: Element): PaperPart | null {
  for (const [selector, part, cells] of PARTS) {
    if (!target.closest(selector)) continue;
    const cell = cells ? target.closest(cells) : null;
    return { part, index: cell ? [...(cell.parentElement?.children ?? [])].indexOf(cell) : -1 };
  }
  return null;
}

/** The field that holds what the clicked part says, `settings` for what Nastavení holds, null for nothing. */
export function paperTarget({ part, index }: PaperPart, vatPayer: boolean, items: InvoiceItem[]): string | null {
  switch (part) {
    case 'number':
      return 'f-number';
    case 'customer':
      return 'c-name';
    case 'supplier':
      return 'settings';
    case 'dates': {
      const cells = vatPayer ? ['f-issue', 'f-duzp', 'say-due', 'f-vs'] : ['f-issue', 'say-due', 'f-vs'];
      return cells[index] ?? 'settings';
    }
    case 'items': {
      const item = filledItems(items)[index] ?? items[0];
      return item ? `i-desc-${item.id}` : null;
    }
    case 'totals':
      return 'f-discount';
    case 'pay':
      return 'f-note';
  }
}
