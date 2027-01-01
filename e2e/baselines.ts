import type { Page } from '@playwright/test';

/**
 * How far the text of each field (or button) of the sentence stands from the baseline of the words on its line, in
 * pixels. A field has no baseline to ask for, so it is measured on a copy of its one line of text.
 */
export function baselineOffsets(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const probe = () => {
      const mark = document.createElement('span');
      mark.style.cssText = 'display:inline-block;width:0;height:0';
      return mark;
    };
    const words = [...document.querySelectorAll('.say .say__word')].flatMap((word) => {
      const mark = probe();
      // Before the first letter: a probe after a trailing space would be moved to the next line.
      word.prepend(mark);
      const { bottom } = mark.getBoundingClientRect();
      mark.remove();
      return word.textContent?.trim() ? [bottom] : [];
    });
    return [...document.querySelectorAll<HTMLElement>('.say .grow > .input, .say .blank')].map((field) => {
      const style = getComputedStyle(field);
      const box = field.getBoundingClientRect();
      const line = document.createElement('div');
      line.style.cssText = `position:absolute;visibility:hidden;white-space:pre;line-height:${box.height}px`;
      line.style.fontFamily = style.fontFamily;
      line.style.fontSize = style.fontSize;
      line.style.fontWeight = style.fontWeight;
      const mark = probe();
      line.append('x', mark);
      document.body.append(line);
      const text = box.top + mark.getBoundingClientRect().bottom - line.getBoundingClientRect().top;
      line.remove();
      // The nearest words are the ones on the field's line; on a line without words the offset is zero by itself.
      const near = words.filter((word) => Math.abs(word - text) < box.height / 2).map((word) => text - word);
      return near.sort((a, b) => Math.abs(a) - Math.abs(b))[0] ?? 0;
    });
  });
}
