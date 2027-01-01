import { largestBackup } from './largestBackup';

/** An invented grey PNG, as the file a user would pick for their logo. */
export function logoFile(): { name: string; mimeType: string; buffer: Buffer } {
  const backup = JSON.parse(largestBackup('invoo').buffer.toString()) as { logos: { dataUrl: string }[] };
  const base64 = backup.logos[0]!.dataUrl.split(',')[1]!;
  return { name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}

/** A backup whose invoices print twenty different logos: every place for a logo is taken. */
export function fullOfLogosBackup(): { name: string; mimeType: string; buffer: Buffer } {
  const file = largestBackup('invoo');
  const data = JSON.parse(file.buffer.toString()) as {
    invoices: { id: string; number: string; appearance: { logoId: string } }[];
    logos: { id: string; dataUrl: string }[];
  };
  const [invoice] = data.invoices;
  const places = Array.from({ length: 20 }, (_, i) => i + 1);
  data.invoices = places.map((n) => ({
    ...invoice!,
    id: `inv-${n}`,
    number: `2026-08-${String(n).padStart(3, '0')}`,
    appearance: { ...invoice!.appearance, logoId: `logo-${n}` },
  }));
  // Only the signature has to be that of a PNG: these are never looked at.
  data.logos = places.map((n) => ({
    id: `logo-${n}`,
    dataUrl: `data:image/png;base64,${Buffer.from(`\x89PNG\r\n\x1a\nlogo number ${n}`, 'latin1').toString('base64')}`,
  }));
  return { ...file, buffer: Buffer.from(JSON.stringify(data)) };
}
