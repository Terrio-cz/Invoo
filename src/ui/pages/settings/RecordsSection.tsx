import { byDescription, byName } from '../../../domain/records';
import { SavedRecords } from '../../components/SavedRecords';
import type { SettingsState } from './useSettings';

/** The customers and items remembered from saved invoices. */
export function RecordsSection({ settings }: { settings: SettingsState }) {
  const { data, newInvoiceFor, deleteCustomer, deleteItem } = settings;
  return (
    <div className="records" id="sekce-ulozene" tabIndex={-1}>
      <SavedRecords
        customers={[...data.customers].sort(byName)}
        items={[...data.items].sort(byDescription)}
        onNewInvoice={newInvoiceFor}
        onDeleteCustomer={deleteCustomer}
        onDeleteItem={deleteItem}
      />
    </div>
  );
}
