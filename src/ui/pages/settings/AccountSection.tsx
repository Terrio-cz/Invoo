import { Field } from '../../components/Field';
import { Unbroken } from '../../components/Unbroken';
import { onEnter } from '../../onEnter';
import type { AccountEntry } from './useAccountEntry';

/** Where the money goes. */
export function AccountSection({ account }: { account: AccountEntry }) {
  const { input, text, note, change, judge } = account;
  const wrong = note.tone === 'error';
  return (
    <section className="block" id="sekce-ucet" aria-labelledby="sekce-ucet-title" tabIndex={-1}>
      <h2 id="sekce-ucet-title">Kam ti mají platit</h2>
      <Field label="Číslo účtu" htmlFor="s-account">
        {/* No maxLength and no numeric keypad: nothing may be cut off, and the account has a dash, a slash or letters. */}
        <input
          ref={input}
          id="s-account"
          type="text"
          className="input"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby="s-account-hint s-account-state"
          aria-invalid={wrong || undefined}
          value={text}
          onChange={(event) => change(event.target.value, (event.nativeEvent as InputEvent).inputType)}
          onBlur={judge}
          onKeyDown={(event) => onEnter(event, judge)}
        />
        <p className="field__hint" id="s-account-hint">
          <Unbroken text="Opiš ho i s kódem banky za lomítkem, třeba 19-2000145399/0800. Může to být i IBAN." />
        </p>
      </Field>
      <p className={wrong ? 'field__hint field__hint--error' : 'block__state'} id="s-account-state" role="status">
        <Unbroken text={note.text} />
      </p>
    </section>
  );
}
