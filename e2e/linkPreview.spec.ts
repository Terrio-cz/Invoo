import { expect, test } from './test';

const IMAGE = 'https://invoo.cz/link-preview.png';
const ALT = 'Invoo: Napiš jednu větu. Faktura je hotová. Pod tím nakloněná faktura na 8 500 Kč v papírových mracích.';

const PAGES = [
  {
    path: './',
    url: 'https://invoo.cz/',
    title: 'Invoo · Faktury zdarma a bez registrace',
    description: 'Napiš, komu, kolik a za co. Invoo z toho udělá fakturu s QR platbou a pohlídá, co je po splatnosti.',
  },
  {
    path: './soukromi.html',
    url: 'https://invoo.cz/soukromi.html',
    title: 'Soukromí · Invoo',
    description: 'Kde má Invoo tvoje faktury, co se kam posílá a jak to zrušit.',
  },
];

// Crawlers read the served HTML and run no script, so the test reads it the same way.
function attributes(html: string, tag: 'meta' | 'link'): Record<string, string>[] {
  return [...html.matchAll(new RegExp(`<${tag}\\s[^>]*>`, 'g'))].map(([element]) =>
    Object.fromEntries(
      Array.from(element.matchAll(/([\w-]+)="([^"]*)"/g), (match) => [String(match[1]), String(match[2])]),
    ),
  );
}

for (const { path, url, title, description } of PAGES) {
  test(`${path} carries the card of a shared link`, async ({ request }) => {
    const html = await (await request.get(path)).text();
    const expected = {
      'og:type': 'website',
      'og:site_name': 'Invoo',
      'og:locale': 'cs_CZ',
      'og:url': url,
      'og:title': title,
      'og:description': description,
      'og:image': IMAGE,
      'og:image:type': 'image/png',
      'og:image:width': '1200',
      'og:image:height': '630',
      'og:image:alt': ALT,
      'twitter:card': 'summary_large_image',
      'twitter:title': title,
      'twitter:description': description,
      'twitter:image': IMAGE,
      'twitter:image:alt': ALT,
    };
    const found = attributes(html, 'meta')
      .map((meta) => [meta.property ?? meta.name ?? '', meta.content] as const)
      .filter(([name]) => name.startsWith('og:') || name.startsWith('twitter:'));
    expect(found.sort()).toEqual(Object.entries(expected).sort());
    const canonical = attributes(html, 'link').filter((link) => link.rel === 'canonical');
    expect(canonical.map((link) => link.href)).toEqual([url]);
  });
}

test('the card image is served with the declared type and size', async ({ request }) => {
  const response = await request.get(`.${new URL(IMAGE).pathname}`);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toBe('image/png');
  const png = await response.body();
  // The PNG signature, then the IHDR chunk with width and height.
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  // WhatsApp drops a bigger image.
  expect(png.byteLength).toBeLessThan(300 * 1024);
});
