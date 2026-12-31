import type { Page } from '@playwright/test';

/** Records the type of every file the page creates; read it with `blobTypes`. */
export async function recordBlobTypes(page: Page): Promise<void> {
  await page.evaluate(() => {
    const create = URL.createObjectURL.bind(URL);
    const types: string[] = [];
    Object.assign(window, { blobTypes: types });
    URL.createObjectURL = (object) => {
      if (object instanceof Blob) types.push(object.type);
      return create(object);
    };
  });
}

export function blobTypes(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { blobTypes: string[] }).blobTypes);
}
