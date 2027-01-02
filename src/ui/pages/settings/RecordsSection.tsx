import { byDescription, byName } from '../../../domain/records';
import { CustomerImport } from '../../components/CustomerImport';
import { DraftQuestion } from '../../components/DraftQuestion';
import { SavedRecords } from '../../components/SavedRecords';
import type { SettingsState } from './useSettings';

/** The customers and items remembered from saved invoices. */
export function RecordsSection({ settings }: { settings: SettingsState }) {
  const { data, newInvoiceFor, deleteCustomer, deleteItem, asked, draftCustomer, draftQuestion } = settings;
  const question = asked ? (
    <DraftQuestion
      ref={draftQuestion}
      customer={draftCustomer}
      discardLabel={`Zahodit ji a začít novou pro ${asked.name}`}
      onOpen={settings.openDraft}
      onDiscard={() => settings.newInvoiceAnew(asked)}
    />
  ) : null;
  return (
    <div className="records">
      <SavedRecords
        customers={[...data.customers].sort(byName)}
        items={[...data.items].sort(byDescription)}
        asked={asked ? { customer: asked, question } : null}
        importCustomers={<CustomerImport />}
        onNewInvoice={newInvoiceFor}
        onDeleteCustomer={deleteCustomer}
        onDeleteItem={deleteItem}
      />
    </div>
  );
}
