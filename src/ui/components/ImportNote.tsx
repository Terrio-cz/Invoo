import { czechPlural, type PluralForms } from '../czechPlural';
import { Unbroken } from './Unbroken';

/** More names than this are folded away. */
const SHOWN_NAMES = 5;

interface ImportNoteProps {
  text: string;
  /** The invoices or customers the sentence is about. */
  names: readonly string[];
  forms: PluralForms;
  separator: string;
}

/** A sentence in the preview of an import and whom it is about. */
export function ImportNote({ text, names, forms, separator }: ImportNoteProps) {
  return (
    <li>
      {text}
      {names.length > SHOWN_NAMES ? (
        <details>
          <summary>{czechPlural(names.length, forms)}</summary>
          <p className="import-names">{names.join(separator)}</p>
        </details>
      ) : null}
      {names.length > 0 && names.length <= SHOWN_NAMES ? (
        <p className="import-names">
          <Unbroken text={names.join(separator)} />
        </p>
      ) : null}
    </li>
  );
}
