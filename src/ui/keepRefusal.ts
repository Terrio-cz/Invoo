import { asksTheUser, type KeepingBrowser } from './keepStorage';

/** The user told a browser that asks not to keep the data, for good: asking again would show nothing. */
export async function isKeepDenied(browser: KeepingBrowser = navigator): Promise<boolean> {
  if (!asksTheUser(browser)) return false;
  try {
    return (await browser.permissions?.query({ name: 'persistent-storage' }))?.state === 'denied';
  } catch {
    return false;
  }
}
