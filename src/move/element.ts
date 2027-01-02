/** An element the page is known to have. */
export function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`The page has no ${id}.`);
  return found;
}

export function paragraph(text: string): HTMLParagraphElement {
  const created = document.createElement('p');
  created.textContent = text;
  return created;
}

export function list(texts: readonly string[]): HTMLUListElement {
  const created = document.createElement('ul');
  for (const text of texts) {
    const entry = document.createElement('li');
    entry.textContent = text;
    created.append(entry);
  }
  return created;
}
