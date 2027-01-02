import type { Party } from './invoice';

/**
 * A party as it is written, by its IČO and name: what tells the rows of a list apart. `customerKey` says who the
 * customer is instead, and takes a namesake or a mistyped IČO for the same one.
 */
export const asWritten = ({ ico, name }: Party): string => JSON.stringify([ico, name]);
