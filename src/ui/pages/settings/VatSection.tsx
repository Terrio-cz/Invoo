import { isValidDic } from '../../../czech/dic';
import { LIMITS } from '../../../domain/limits';
import { Field } from '../../components/Field';
import type { SettingsState } from './useSettings';

/** Whether VAT is charged, and the line at the foot of the invoice. */
export function VatSection({ settings }: { settings: SettingsState }) {
  const { form, patch, patchParty } = settings;
  return (
    <section className="card">
      <h2 className="card__title">DPH</h2>
      <div className="segmented" role="group" aria-label="Plátce DPH">
        <button type="button" aria-pressed={!form.vatPayer} onClick={() => patch({ vatPayer: false })}>
          Neplátce DPH
        </button>
        <button type="button" aria-pressed={form.vatPayer} onClick={() => patch({ vatPayer: true })}>
          Plátce DPH
        </button>
      </div>
      {form.vatPayer ? (
        <Field
          label="DIČ"
          htmlFor="s-dic"
          hint={
            form.party.dic && !isValidDic(form.party.dic)
              ? 'České DIČ má tvar CZ a 8 až 10 číslic.'
              : 'U položek se objeví sazby DPH a na faktuře rozpis daně a DUZP.'
          }
        >
          <input
            id="s-dic"
            className="input"
            placeholder="CZ12345678"
            maxLength={LIMITS.text}
            value={form.party.dic}
            onChange={(event) => patchParty({ dic: event.target.value })}
          />
        </Field>
      ) : (
        <p className="field__hint">Na faktuře bude uvedeno „Neplátce DPH“ a ceny se nezdaňují.</p>
      )}
      <Field
        label="Text v patičce faktury"
        htmlFor="s-note"
        hint="Například zápis v živnostenském nebo obchodním rejstříku."
      >
        <input
          id="s-note"
          className="input"
          maxLength={LIMITS.registryNote}
          value={form.registryNote}
          onChange={(event) => patch({ registryNote: event.target.value })}
        />
      </Field>
    </section>
  );
}
