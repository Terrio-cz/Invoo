import { useMemo } from 'react';
import { byDescription, byName } from '../../../domain/records';
import { CustomerImport } from '../../components/CustomerImport';
import { DraftQuestion } from '../../components/DraftQuestion';
import { SavedRecords } from '../../components/SavedRecords';
import type { SettingsState } from './useSettings';

/** One element for good, see SavedRecords. */
const IMPORT = <CustomerImport />;

/** The customers and items remembered from saved invoices. */
export function RecordsSection({ settings }: { settings: SettingsState }) {
  const { data, newInvoiceFor, deleteCustomer, deleteItem, asked, draftCustomer, draftQuestion } = settings;
  const customers = useMemo(() => [...data.customers].sort(byName), [data.customers]);
  const items = useMemo(() => [...data.items].sort(byDescription), [data.items]);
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
        customers={customers}
        items={items}
        asked={asked ? { customer: asked, question } : null}
        importCustomers={IMPORT}
        onNewInvoice={newInvoiceFor}
        onDeleteCustomer={deleteCustomer}
        onDeleteItem={deleteItem}
      />
    </div>
  );
}
