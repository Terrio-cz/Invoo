/**
 * Text of a foreign file made safe to store, compare and show on one line: line breaks and control characters become
 * a space; invisible format characters, which could reorder or hide a part of a name, are removed. Combining marks on one
 * letter are cut to 30 (as in Unicode's stream-safe text): normalizing a long run of them takes quadratic time.
 */
export function cleanText(text: string): string {
  return text
    .replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
    .replace(/\p{Cf}+/gu, '')
    .replace(/(\p{M}{30})\p{M}+/gu, '$1')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The first `max` characters at most, never ending in half of a surrogate pair. */
export function cutText(text: string, max: number): string {
  return text.slice(0, max).replace(/[\ud800-\udbff]$/, '');
}
