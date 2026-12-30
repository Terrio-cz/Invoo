// Chrome on Windows silently ignores a longer mailto link (its limit is about 2,048 characters).
const MAX_LINK = 2_000;

export interface MailText {
  subject: string;
  body: string;
}

function encode(text: string): string {
  // encodeURIComponent throws on half of a surrogate pair, which imported data may hold.
  const wellFormed = text.replace(/\p{Surrogate}/gu, '\uFFFD');
  return encodeURIComponent(wellFormed.replace(/\r\n|\r|\n/g, '\r\n'));
}

/** A link that opens the user's mail program with a draft, no recipient; null when it would be too long to work. */
export function mailtoLink({ subject, body }: MailText): string | null {
  const link = `mailto:?subject=${encode(subject)}&body=${encode(body)}`;
  return link.length > MAX_LINK ? null : link;
}
