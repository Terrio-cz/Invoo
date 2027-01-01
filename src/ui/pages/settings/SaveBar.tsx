import type { SettingsState } from './useSettings';

/** The way to save, at hand wherever the page is scrolled while something is not saved. */
export function SaveBar({ settings }: { settings: SettingsState }) {
  if (!settings.dirty) return null;
  return (
    <div className="savebar savebar--quiet">
      <p className="savebar__sum">Máš neuložené změny.</p>
      <button type="button" className="btn btn--primary" onClick={settings.save}>
        Uložit údaje
      </button>
    </div>
  );
}
