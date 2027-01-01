import { toHash } from '../../router';
import { useFocusAfterRemoval } from '../../useFocusAfterRemoval';
import type { SettingsState } from './useSettings';

/** Where the focus goes once the save button is gone: the way back to the invoice, or else the page's heading. */
function focusWhatIsLeft(): void {
  const next = document.querySelector<HTMLElement>('.savebar a') ?? document.querySelector<HTMLElement>('main h1');
  next?.focus({ preventScroll: true });
}

/** At hand wherever the page is scrolled: the way to save, or else back to the invoice that waits. */
export function SaveBar({ settings }: { settings: SettingsState }) {
  const onClick = useFocusAfterRemoval(focusWhatIsLeft);
  const shown = settings.dirty || settings.invoiceWaits;
  return (
    <div
      className={shown ? `savebar savebar--quiet${settings.dirty ? '' : ' savebar--back'}` : undefined}
      onClick={onClick}
    >
      {settings.dirty ? (
        <>
          <p className="savebar__sum">Máš neuložené změny.</p>
          <button type="button" className="btn btn--primary" onClick={() => settings.save()}>
            Uložit údaje
          </button>
        </>
      ) : settings.invoiceWaits ? (
        <a className="btn btn--primary" href={toHash({ name: 'nova' })}>
          Zpátky k rozepsané faktuře
        </a>
      ) : null}
    </div>
  );
}
