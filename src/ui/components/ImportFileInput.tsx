import type { RefObject } from 'react';
import { IconUpload } from './Icons';

interface ImportFileInputProps {
  /** Prefix of the ids of the input, its hint and its error. */
  id: string;
  /** What the file is and what happens with it. */
  hint: string;
  label: string;
  accept: string;
  error: string | null;
  input: RefObject<HTMLInputElement | null>;
  onPick: (file: File | undefined) => void;
}

/** The closed card of an import: what it is for and the button that picks the file. */
export function ImportFileInput({ id, hint, label, accept, error, input, onPick }: ImportFileInputProps) {
  return (
    <>
      <p id={`${id}-hint`}>{hint}</p>
      <input
        ref={input}
        id={`${id}-file`}
        className="visually-hidden file-input"
        type="file"
        accept={accept}
        aria-describedby={error ? `${id}-error` : `${id}-hint`}
        aria-invalid={error ? true : undefined}
        onChange={(event) => onPick(event.target.files?.[0])}
      />
      <label className="btn btn--outline" htmlFor={`${id}-file`}>
        <IconUpload size={18} />
        {label}
      </label>
      {error ? (
        <p className="field__hint field__hint--error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
