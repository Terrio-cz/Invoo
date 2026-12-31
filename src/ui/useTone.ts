import { useLayoutEffect } from 'react';
import type { InvoiceStatus } from '../domain/invoiceStatus';

/** The sky over the page: how the money stands, or a page without any. */
export type Tone = InvoiceStatus | 'draft' | 'calm' | 'plain';

const THEME: Record<Tone, string> = {
  pending: '#83c2f2',
  overdue: '#9dbfea',
  paid: '#7fc9ec',
  draft: '#c4e0f5',
  calm: '#cfe3f2',
  plain: '#cfe3f2',
};

/** Colours the sky and the browser's own bar on a phone. */
export function useTone(tone: Tone): void {
  useLayoutEffect(() => {
    document.documentElement.dataset.tone = tone;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME[tone]);
  }, [tone]);
}
