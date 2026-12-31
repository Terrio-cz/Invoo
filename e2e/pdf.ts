import { inflateSync } from 'node:zlib';
import { expect, type Page } from '@playwright/test';

export interface PdfPage {
  /** Without whitespace. */
  text: string;
  /** The size of a CSS pixel on paper: 0.75 pt, less when Chromium shrank the content to fit. */
  pointsPerPx: number;
}

/**
 * Every page as printed with the print CSS. Reads what Chromium writes: plain objects, deflated streams and a
 * ToUnicode map per font.
 */
export async function pdfPages(page: Page): Promise<PdfPage[]> {
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  const objects = new Map(
    [...pdf.matchAll(/(?:^|\n)(\d+) 0 obj\b([\s\S]*?)\bendobj/g)].map((match) => [match[1]!, match[2]!]),
  );
  const object = (id: string) => objects.get(id) ?? '';
  const stream = (id: string) => {
    const body = /stream\r?\n([\s\S]*?)\r?\nendstream/.exec(object(id))?.[1] ?? '';
    return object(id).includes('/FlateDecode') ? inflateSync(Buffer.from(body, 'latin1')).toString('latin1') : body;
  };
  const unicode = (hex: string) => String.fromCharCode(...(hex.match(/.{4}/g) ?? []).map((unit) => parseInt(unit, 16)));

  const glyphs = (font: string) => {
    const cmap = stream(/\/ToUnicode (\d+) 0 R/.exec(object(font))?.[1] ?? '');
    const map = new Map<number, string>();
    for (const [, block] of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const [, code, text] of block!.matchAll(/<(\w+)>\s*<(\w+)>/g)) map.set(parseInt(code!, 16), unicode(text!));
    }
    for (const [, block] of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const [, from, to, text] of block!.matchAll(/<(\w+)>\s*<(\w+)>\s*<(\w+)>/g)) {
        const [first, last, base] = [from!, to!, text!].map((hex) => parseInt(hex, 16)) as [number, number, number];
        for (let code = first; code <= last; code++) map.set(code, String.fromCharCode(base + code - first));
      }
    }
    return { map, width: /begincodespacerange\s*<(\w+)>/.exec(cmap)?.[1]!.length ?? 4 };
  };

  const textOf = (content: string, resources: string): string => {
    const referenced = (name: string) =>
      new Map([...resources.matchAll(new RegExp(`/(${name}\\d+) (\\d+) 0 R`, 'g'))].map((m) => [m[1]!, m[2]!]));
    const fonts = referenced('F');
    const forms = referenced('X');
    let font = glyphs('');
    let text = '';
    for (const [, fontName, hex, form] of content.matchAll(/\/(F\d+) [\d.]+ Tf|<([0-9A-Fa-f]+)>|\/(X\d+) Do/g)) {
      if (fontName) font = glyphs(fonts.get(fontName) ?? '');
      else if (hex) {
        for (const code of hex.match(new RegExp(`.{${font.width}}`, 'g')) ?? []) {
          text += font.map.get(parseInt(code, 16)) ?? '';
        }
      } else {
        const id = forms.get(form!) ?? '';
        if (object(id).includes('/Subtype /Form')) text += textOf(stream(id), object(id));
      }
    }
    return text;
  };

  // The page tree lists the pages in reading order; object numbers do not.
  const pageIds = (id: string): string[] => {
    const kids = /\/Kids \[([^\]]*)\]/.exec(object(id))?.[1];
    if (kids === undefined) return [id];
    return [...kids.matchAll(/(\d+) 0 R/g)].flatMap((kid) => pageIds(kid[1]!));
  };
  const root = /\/Pages (\d+) 0 R/.exec(pdf)?.[1] ?? '';
  return pageIds(root).map((id) => {
    const source = object(id);
    const resources = /\/Resources (\d+) 0 R/.exec(source)?.[1];
    const contents = /\/Contents (\d+) 0 R/.exec(source)?.[1] ?? '';
    const content = stream(contents);
    // The page's own transform and the content's inside it.
    const [pageScale, contentScale] = [...content.matchAll(/([\d.]+) 0 0 -?[\d.]+ -?[\d.]+ -?[\d.]+ cm/g)].map(
      (match) => Number(match[1]),
    );
    return {
      text: textOf(content, resources ? object(resources) : source).replace(/\s/g, ''),
      pointsPerPx: pageScale! * contentScale!,
    };
  });
}

/** The invoice on screen printed with the page size and margins of the print CSS must be exactly one A4 page. */
export async function expectOneA4Page(page: Page): Promise<void> {
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  // Page objects (`/Type /Page`), not the page tree (`/Type /Pages`). Chromium writes them uncompressed.
  expect(pdf.match(/\/Type\s*\/Page(?![A-Za-z])/g) ?? []).toHaveLength(1);
  const box = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(pdf);
  expect(Number(box?.[1])).toBeCloseTo(595, 0);
  expect(Number(box?.[2])).toBeCloseTo(842, 0);
}
