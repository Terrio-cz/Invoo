import { compactIco, isValidIco } from '../czech/ico';
import type { Party } from './invoice';

/** Somebody gave the party an IČO, but one that fails its check. A blank one is not meant. */
export const hasUncheckedIco = ({ ico }: Party): boolean => compactIco(ico) !== '' && !isValidIco(ico);
