import type { LinkKind } from '../storage/linkedFileSync';
import { useToast } from './components/Toast';
import type { Sync } from './linkedFileContext';

/** Lets the user pick the file on the disk to link. */
export function useLinkFile(sync: Sync | null): (kind: LinkKind) => Promise<void> {
  const toast = useToast();
  return async (kind) => {
    if ((await sync?.link(kind)) === 'failed') toast('Výběr souboru se nepodařilo otevřít. Zkus to znovu.');
  };
}
