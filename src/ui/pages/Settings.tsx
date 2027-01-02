import { AdSlot } from '../components/AdSlot';
import { Eyes } from '../components/Eyes';
import { FakturoidImport } from '../components/FakturoidImport';
import { InvoicePaper } from '../components/InvoicePaper';
import { LeaveDialog } from '../components/LeaveDialog';
import { SalesRecordSetting } from '../components/SalesRecordSetting';
import { todayIso } from '../clock';
import { previewInvoice } from '../previewInvoice';
import { useDocumentTitle } from '../useDocumentTitle';
import { AccountSection } from './settings/AccountSection';
import { DataSection } from './settings/DataSection';
import { JumpLinks } from './settings/JumpLinks';
import { LookSection } from './settings/LookSection';
import { RecordsSection } from './settings/RecordsSection';
import { SaveBar } from './settings/SaveBar';
import { SupplierSection } from './settings/SupplierSection';
import { useAccountEntry } from './settings/useAccountEntry';
import { useSettings } from './settings/useSettings';
import { VatSection } from './settings/VatSection';

export function Settings() {
  const { settings, account } = useAccountEntry(useSettings());
  useDocumentTitle('Nastavení');

  return (
    <div className="studio studio--settings">
      <form className="studio__form" onSubmit={(event) => event.preventDefault()} noValidate>
        <header className="studio__head">
          <h1 tabIndex={-1}>Nastavení</h1>
          <p>Vyplníš jednou a na každé nové faktuře to bude samo.</p>
        </header>
        <JumpLinks />
        <SupplierSection settings={settings} />
        <AccountSection account={account} />
        <VatSection settings={settings} />
        <LookSection settings={settings} />
        {/* Right after what it saves, for the keyboard; CSS keeps it at the foot of the page. */}
        <SaveBar settings={settings} />
        <DataSection settings={settings} />
        <FakturoidImport />
        <SalesRecordSetting />
        <RecordsSection settings={settings} />
      </form>

      <aside className="studio__desk" aria-label="Náhled nové faktury">
        <div className="studio__caption">
          <Eyes size={26} mood="read" />
          <span>Tak bude vypadat nová faktura</span>
        </div>
        <figure className="appearance__desk" aria-label="Náhled vzhledu faktury">
          <InvoicePaper invoice={previewInvoice(settings.form, todayIso())} logo={settings.logo} />
        </figure>
      </aside>
      {settings.leaving ? (
        <LeaveDialog
          title="Uložit změny v údajích?"
          saveLabel="Uložit údaje"
          onStay={settings.stay}
          onDiscard={settings.discardAndGo}
          onSave={settings.saveAndGo}
        />
      ) : null}
      <AdSlot />
    </div>
  );
}
