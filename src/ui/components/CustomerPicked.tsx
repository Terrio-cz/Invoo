import { useMemo, useState } from 'react';
import {
  recogniseCustomerColumns,
  type ChosenColumns,
  type CustomerField,
  type CustomerTable,
} from '../../domain/customerColumns';
import { planCustomerImport } from '../../domain/customerImport';
import { readCustomers } from '../../domain/customerRows';
import { freeColumns } from '../customerColumnText';
import { CUSTOMERS, czechPlural } from '../czechPlural';
import type { CustomerFile } from '../readCustomerFile';
import { useStore } from '../StoreProvider';
import { notStored } from '../texts';
import { CustomerColumnChoice } from './CustomerColumnChoice';
import { CustomerPreview } from './CustomerPreview';
import { useToast } from './Toast';

interface CustomerPickedProps {
  file: CustomerFile;
  fileName: string;
  onClose: () => void;
}

const isNameMissing = (table: CustomerTable) => table.missing.includes('name');

/** The choices that still have their column and are still asked for. */
function keptChoices(chosen: ChosenColumns, table: CustomerTable): ChosenColumns {
  return Object.fromEntries(
    Object.entries(chosen).filter(
      ([field, index]) => index < table.columns.length && table.missing.includes(field as CustomerField),
    ),
  );
}

/** What the picked list would add, the choice of its columns, and the import itself. */
export function CustomerPicked({ file, fileName, onClose }: CustomerPickedProps) {
  const { data, dispatch } = useStore();
  const toast = useToast();
  const [table, setTable] = useState(file.table);
  const [chosen, setChosen] = useState<ChosenColumns>({});
  // Once asked for, the choice stays in its place: it must not jump away from under the hand.
  const [asked, setAsked] = useState(isNameMissing(file.table));
  const [headingError, setHeadingError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const nameKnown = !isNameMissing(table) || chosen.name !== undefined;
  const read = useMemo(() => (nameKnown ? readCustomers(table, chosen) : null), [table, chosen, nameKnown]);
  // From the customers as they are now: what another tab stores under an open preview changes it.
  const plan = useMemo(() => read && planCustomerImport(read, data.customers), [read, data.customers]);

  const choose = (field: CustomerField, column: number | null) => {
    setError(null);
    const next = { ...chosen };
    if (column === null) delete next[field];
    else next[field] = column;
    setChosen(next);
  };

  const setHeading = (hasHeading: boolean) => {
    setError(null);
    try {
      const next = recogniseCustomerColumns(file.rows, hasHeading);
      setTable(next);
      setChosen(keptChoices(chosen, next));
      if (isNameMissing(next)) setAsked(true);
      setHeadingError(null);
    } catch (reason) {
      setHeadingError(reason instanceof Error ? reason.message : 'Soubor se takhle nepodařilo přečíst.');
    }
  };

  const confirm = () => {
    if (!plan) return;
    const { added, completed } = plan;
    const outcome = dispatch({ type: 'customers/import', customers: [...added, ...completed] });
    if (outcome.result === 'rejected') {
      setError(outcome.reason);
      return;
    }
    if (outcome.result === 'kept') toast(notStored('změny v odběratelích zůstanou'));
    else if (added.length > 0) toast(`Hotovo. Přidáno: ${czechPlural(added.length, CUSTOMERS)}.`, 'happy');
    else toast('Hotovo. Chybějící údaje jsou doplněné.', 'happy');
    onClose();
  };

  return (
    <CustomerPreview
      plan={plan}
      columns={
        <CustomerColumnChoice
          table={table}
          chosen={chosen}
          asked={asked}
          headingError={headingError}
          onChoose={choose}
          onHeading={setHeading}
        />
      }
      asked={asked}
      unused={freeColumns(table, chosen)}
      fileName={fileName}
      guessed={file.guessed}
      error={error}
      onConfirm={confirm}
      onCancel={onClose}
    />
  );
}
