import type { ChosenColumns, CustomerField, CustomerTable } from '../../domain/customerColumns';
import { columnOption, FIELD_LABEL, freeColumns, recognisedColumns } from '../customerColumnText';
import { Field } from './Field';
import { Toggle } from './Toggle';

interface CustomerColumnChoiceProps {
  table: CustomerTable;
  chosen: ChosenColumns;
  /** The user has to choose, so nothing is folded away. */
  asked: boolean;
  /** Why the first row cannot be read the other way. */
  headingError: string | null;
  onChoose: (field: CustomerField, column: number | null) => void;
  onHeading: (hasHeading: boolean) => void;
}

/** Which column holds what: asked only for what was not recognised. */
export function CustomerColumnChoice({
  table,
  chosen,
  asked,
  headingError,
  onChoose,
  onHeading,
}: CustomerColumnChoiceProps) {
  const { missing, unused, columns } = table;
  const free = freeColumns(table, chosen);
  /** What the field may be: a free column or the one it has. A name is a must, so then any column will do. */
  const optionsOf = (field: CustomerField) => {
    if (field === 'name' && unused.length === 0) return columns.filter(({ heading, sample }) => heading || sample);
    return unused.filter((column) => free.includes(column) || chosen[field] === column.index);
  };
  const canChoose = missing.length > 0 && (unused.length > 0 || missing.includes('name'));
  const recognised = recognisedColumns(table);

  const body = (
    <div className="import-columns">
      {canChoose ? (
        <div className="import-fields">
          {missing.map((field) => (
            <Field key={field} label={FIELD_LABEL[field]} htmlFor={`customer-column-${field}`}>
              <select
                id={`customer-column-${field}`}
                className="input"
                value={chosen[field] ?? ''}
                required={field === 'name'}
                onChange={({ target }) => onChoose(field, target.value === '' ? null : Number(target.value))}
              >
                {field !== 'name' ? <option value="">V souboru není</option> : null}
                {field === 'name' && chosen.name === undefined ? <option value="">Vyber sloupec</option> : null}
                {optionsOf(field).map((column) => (
                  <option key={column.index} value={column.index}>
                    {columnOption(column)}
                  </option>
                ))}
              </select>
            </Field>
          ))}
        </div>
      ) : null}
      {recognised.length > 0 ? (
        <ul className="import-notes">
          {recognised.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      ) : null}
      <Toggle checked={table.hasHeading} onChange={onHeading} label="První řádek jsou nadpisy sloupců" />
      {headingError !== null ? (
        <p className="field__hint field__hint--error" role="alert">
          {headingError}
        </p>
      ) : null}
    </div>
  );
  if (asked) return body;
  return (
    <details>
      <summary>{canChoose ? 'Doplnit sloupce' : 'Sloupce v souboru'}</summary>
      {body}
    </details>
  );
}
