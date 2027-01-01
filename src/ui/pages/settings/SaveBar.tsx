import { toHash } from '../../router';
import type { SettingsState } from './useSettings';

/** At hand wherever the page is scrolled: the way to save, or else back to the invoice that waits. */
export function SaveBar({ settings }: { settings: SettingsState }) {
  if (!settings.dirty) {
    return settings.invoiceWaits ? (
      <div className="savebar savebar--quiet savebar--back">
        <a className="btn btn--primary" href={toHash({ name: 'nova' })}>
          Zpátky k rozepsané faktuře
        </a>
      </div>
    ) : null;
  }
  return (
    <div className="savebar savebar--quiet">
      <p className="savebar__sum">Máš neuložené změny.</p>
      <button type="button" className="btn btn--primary" onClick={() => settings.save()}>
        Uložit údaje
      </button>
    </div>
  );
}
