/** Text is a plain string here; only xmlDocument turns it into markup, so no caller can forget to escape it. */
export interface XmlElement {
  name: string;
  attributes: Record<string, string>;
  content: string | XmlElement[];
}

/** An element with text or with children; a null child is left out. */
export function element(
  name: string,
  content: string | readonly (XmlElement | null)[],
  attributes: Record<string, string> = {},
): XmlElement {
  return {
    name,
    attributes,
    content: typeof content === 'string' ? content : content.filter((child) => child !== null),
  };
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

// XML 1.0 § 2.2: a file with one of these is refused whole, and no escape can carry them. With the `u` flag \p{Cs} is
// a lone surrogate only. \p{Cc} also takes the C1 controls, which are allowed but discouraged.
const NOT_XML = /(?![\t\n])\p{Cc}|\p{Cs}|[\ufffe\uffff]/gu;

function escapeText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(NOT_XML, '')
    .replace(/[&<>"']/g, (char) => ENTITIES[char] ?? '');
}

/** A reader turns a tab or a newline of an attribute into a space anyway (§ 3.3.3). */
const escapeAttribute = (text: string) => escapeText(text).replace(/[\t\n]/g, ' ');

function serialize({ name, attributes, content }: XmlElement, indent: string): string {
  const open = Object.entries(attributes).reduce(
    (tag, [key, value]) => `${tag} ${key}="${escapeAttribute(value)}"`,
    `${indent}<${name}`,
  );
  if (content.length === 0) return `${open}/>\n`;
  if (typeof content === 'string') return `${open}>${escapeText(content)}</${name}>\n`;
  const children = content.map((child) => serialize(child, `${indent}  `)).join('');
  return `${open}>\n${children}${indent}</${name}>\n`;
}

export function xmlDocument(root: XmlElement): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${serialize(root, '')}`;
}
