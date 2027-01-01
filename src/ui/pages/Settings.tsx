import { AdSlot } from '../components/AdSlot';
import { DriveCard } from '../components/DriveCard';
import { FakturoidImport } from '../components/FakturoidImport';
import { LinkedFileOption } from '../components/LinkedFileOption';
import { useDocumentTitle } from '../useDocumentTitle';
import { AccountSection } from './settings/AccountSection';
import { DataSection } from './settings/DataSection';
import { LookSection } from './settings/LookSection';
import { RecordsSection } from './settings/RecordsSection';
import { SupplierSection } from './settings/SupplierSection';
import { useSettings } from './settings/useSettings';
import { VatSection } from './settings/VatSection';

export function Settings() {
  const settings = useSettings();
  useDocumentTitle('Nastavení');

  return (
    <div className="page container">
      <header className="page__head">
        <div>
          <h1>Nastavení</h1>
          <p className="page__lead">Údaje o tobě se propisují na každou novou fakturu. Vyplníš je jednou.</p>
        </div>
      </header>

      <div className="settings">
        <form className="settings__form" onSubmit={(event) => event.preventDefault()} noValidate>
          <SupplierSection settings={settings} />

          <VatSection settings={settings} />

          <AccountSection settings={settings} />

          <LookSection settings={settings} />

          <div className="editor__save">
            <button
              type="button"
              className="btn btn--primary btn--lg"
              onClick={settings.save}
              disabled={!settings.dirty}
            >
              Uložit údaje
            </button>
            {settings.dirty ? <span className="field__hint">Máš neuložené změny.</span> : null}
          </div>

          <RecordsSection settings={settings} />
        </form>

        <aside className="settings__side">
          <DriveCard />

          <DataSection settings={settings} />

          <LinkedFileOption />

          <FakturoidImport />

          <AdSlot />
        </aside>
      </div>
    </div>
  );
}
