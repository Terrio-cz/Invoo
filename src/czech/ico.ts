const WEIGHTS = [8, 7, 6, 5, 4, 3, 2];

/** An IČO as it is compared: people write it with spaces too. */
export function compactIco(text: string): string {
  return text.replace(/\s/g, '');
}

/** IČO: 8 digits whose last one is the mod-11 check of the first seven. */
export function isValidIco(text: string): boolean {
  const ico = compactIco(text);
  if (!/^\d{8}$/.test(ico)) return false;
  const sum = WEIGHTS.reduce((acc, weight, i) => acc + weight * Number(ico[i]), 0);
  return (11 - (sum % 11)) % 10 === Number(ico[7]);
}
