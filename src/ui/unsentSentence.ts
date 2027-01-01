import { LIMITS } from '../domain/limits';
import { isEmptySentence, type Sentence } from '../domain/sentenceDraft';
import { own } from '../storage/untrustedJson';
import { readTab, writeTab } from './tabStorage';

const KEY = 'invoo.unsent';

const isText = (value: unknown): value is string => typeof value === 'string' && value.length <= LIMITS.text;

/** The sentence of the landing page that is not a draft yet, as this tab kept it; anything else stored is ignored. */
export function readUnsent(): Sentence | null {
  const stored = readTab(KEY);
  if (!stored) return null;
  const [customer, description, unitPriceCents] = [
    own(stored, 'customer'),
    own(stored, 'description'),
    own(stored, 'unitPriceCents'),
  ];
  const isPrice = Number.isSafeInteger(unitPriceCents) && Math.abs(unitPriceCents as number) <= LIMITS.unitPriceCents;
  return isText(customer) && isText(description) && isPrice
    ? { customer, description, unitPriceCents: unitPriceCents as number }
    : null;
}

export function writeUnsent(sentence: Sentence): void {
  writeTab(KEY, isEmptySentence(sentence) ? null : sentence);
}
