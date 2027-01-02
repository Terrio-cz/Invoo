import type { ChosenTable } from '../../domain/customerChoice';
import type { CustomerField } from '../../domain/customerColumns';
import { columnOption, FIELD_LABEL, usedColumns } from '../customerColumnText';
import { Field } from './Field';
import { Toggle } from './Toggle';

interface CustomerColumnChoiceProps {
  chosen: ChosenTable;
  /** The user has to choose, so nothing is folded away. */
  asked: boolean;
  /** Why the first row cannot be read the other way. */
  headingError: string | null;
  onChoose: (field: CustomerField, column: number | null) => void;
  onHeading: (hasHeading: boolean) => void;
}

/** Which column holds what: asked only for what the heading did not say. */
export function CustomerColumnChoice({ chosen, asked, headingError, onChoose, onHeading }: CustomerColumnChoiceProps) {
  const { table, selects } = chosen;
  const canChoose = selects.some(({ options }) => options.length > 0);
  // Open selects show what was chosen; folded away, the whole list does.
  const used = usedColumns(table, asked && canChoose ? selects.map(({ field }) => field) : []);

  const body = (
    <div className="import-columns">
      {canChoose ? (
        <div className="import-fields">
          {selects.map(({ field, column, options }) => (
            <Field key={field} label={FIELD_LABEL[field]} htmlFor={`customer-column-${field}`}>
              <select
                id={`customer-column-${field}`}
                className="input"
                value={column ?? ''}
                required={field === 'name'}
                onChange={({ target }) => onChoose(field, target.value === '' ? null : Number(target.value))}
              >
                {field !== 'name' ? <option value="">V souboru není</option> : null}
                {field === 'name' && column === null ? <option value="">Vyber sloupec</option> : null}
                {options.map((option) => (
                  <option key={option.index} value={option.index}>
                    {columnOption(option)}
                  </option>
                ))}
              </select>
            </Field>
          ))}
        </div>
      ) : null}
      {used.length > 0 ? (
        <ul className="import-notes">
          {used.map((text) => (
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
      <summary>{table.unused.length > 0 && table.missing.length > 0 ? 'Doplnit sloupce' : 'Sloupce v souboru'}</summary>
      {body}
    </details>
  );
}
