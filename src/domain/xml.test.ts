import { describe, expect, it } from 'vitest';
import { element, xmlDocument } from './xml';

describe('xmlDocument', () => {
  it('escapes markup typed into text', () => {
    expect(xmlDocument(element('Note', `<b a="1">&amp;</b> ]]> 'x'`))).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<Note>&lt;b a=&quot;1&quot;&gt;&amp;amp;&lt;/b&gt; ]]&gt; &apos;x&apos;</Note>\n',
    );
  });

  it.each([
    ['a control character', 'a\u0001b\u0000c', 'abc'],
    ['a lone surrogate', 'a\ud800b\udc00c', 'abc'],
    ['a non-character', 'a\ufffeb\uffffc', 'abc'],
  ])('drops %s, which no XML file may hold', (_what, typed, kept) => {
    expect(xmlDocument(element('Note', typed))).toContain(`<Note>${kept}</Note>`);
  });

  it.each([
    ['an emoji', 'díky 🙂', 'díky 🙂'],
    ['a tab and a newline', 'a\tb\nc', 'a\tb\nc'],
    ['a Windows and an old Mac line end as a newline', 'a\r\nb\rc', 'a\nb\nc'],
  ])('keeps %s', (_what, typed, kept) => {
    expect(xmlDocument(element('Note', typed))).toContain(`<Note>${kept}</Note>`);
  });

  it('keeps a hostile attribute on one line inside its quotes', () => {
    expect(xmlDocument(element('Q', '1', { unitCode: 'k"s\n<\t&' }))).toContain(
      '<Q unitCode="k&quot;s &lt; &amp;">1</Q>',
    );
  });

  it('leaves out a null child', () => {
    expect(xmlDocument(element('A', [null, element('B', '')]))).toContain('<A>\n  <B/>\n</A>');
  });
});
