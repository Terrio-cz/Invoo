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
      className={`settings-bar${shown ? ' savebar savebar--quiet' : ''}${shown && !settings.dirty ? ' savebar--back' : ''}`}
      onClick={onClick}
    >
      {/* Always rendered, so that screen readers announce that something is not saved. */}
      <p className="savebar__sum" role="status">
        {settings.dirty ? 'Máš neuložené změny.' : ''}
      </p>
      {settings.dirty ? (
        <button type="button" className="btn btn--primary" onClick={() => settings.save()}>
          Uložit údaje
        </button>
      ) : settings.invoiceWaits ? (
        <a className="btn btn--primary" href={toHash({ name: 'nova' })}>
          Zpátky k rozepsané faktuře
        </a>
      ) : null}
    </div>
  );
}
