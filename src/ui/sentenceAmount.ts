import { formatCzk } from '../domain/money';

/** An amount inside a sentence or on a button: without ",00", which reads as noise there. The paper keeps it. */
export function sentenceAmount(cents: number): string {
  return formatCzk(cents).replace(/,00(?=\s*Kč$)/, '');
}
