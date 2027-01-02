import { isValidDic } from '../../../czech/dic';
import { LIMITS } from '../../../domain/limits';
import { Field } from '../../components/Field';
import type { SettingsState } from './useSettings';

/** Whether VAT is charged. */
export function VatSection({ settings }: { settings: SettingsState }) {
  const { form, patch, patchParty } = settings;
  return (
    <section className="block" id="sekce-dph" aria-labelledby="sekce-dph-title" tabIndex={-1}>
      <h2 id="sekce-dph-title">Jsi plátce DPH?</h2>
      <div className="segmented" role="group" aria-label="Plátce DPH">
        <button type="button" aria-pressed={!form.vatPayer} onClick={() => patch({ vatPayer: false })}>
          Ne, nejsem
        </button>
        <button type="button" aria-pressed={form.vatPayer} onClick={() => patch({ vatPayer: true })}>
          Ano, jsem
        </button>
      </div>
      {form.vatPayer ? (
        <Field
          label="DIČ"
          htmlFor="s-dic"
          hint={
            form.party.dic && !isValidDic(form.party.dic)
              ? 'České DIČ má tvar CZ a 8 až 10 číslic.'
              : 'U položek se objeví sazby DPH a na faktuře rozpis daně.'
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
        <p className="field__hint">Když nemáš registraci k DPH, nech to takhle. Na faktuře bude „Neplátce DPH“.</p>
      )}
    </section>
  );
}
