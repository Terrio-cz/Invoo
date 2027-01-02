import { setPrintTitle } from './printTitle';

/** Prints one part of the page: `data-printing` on the element tells its print CSS to hide everything beside it. */
export function printElement(element: HTMLElement, title: string): void {
  // A browser that skips `afterprint` leaves a mark behind, and two marked parts would print together.
  for (const marked of document.querySelectorAll<HTMLElement>('[data-printing]')) delete marked.dataset.printing;
  element.dataset.printing = '';
  window.addEventListener('afterprint', () => delete element.dataset.printing, { once: true });
  setPrintTitle(title);
  window.print();
}
