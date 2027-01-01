import { Field } from '../../components/Field';
import { ibanPreview } from './ibanPreview';
import type { SettingsState } from './useSettings';

const BANKS: [string, string][] = [
  ['0100', 'Komerční banka'],
  ['0300', 'ČSOB'],
  ['0600', 'MONETA Money Bank'],
  ['0710', 'Česká národní banka'],
  ['0800', 'Česká spořitelna'],
  ['2010', 'Fio banka'],
  ['2700', 'UniCredit Bank'],
  ['3030', 'Air Bank'],
  ['5500', 'Raiffeisenbank'],
  ['6210', 'mBank'],
];

/** Where the money goes. */
export function AccountSection({ settings }: { settings: SettingsState }) {
  const { form, patch } = settings;
  const banks =
    form.bankCode && !BANKS.some(([code]) => code === form.bankCode)
      ? [...BANKS, [form.bankCode, 'jiná banka'] as [string, string]]
      : BANKS;
  return (
    <section className="card">
      <h2 className="card__title">Bankovní účet</h2>
      <div className="account">
        <Field label="Předčíslí" htmlFor="s-prefix">
          <input
            id="s-prefix"
            className="input"
            inputMode="numeric"
            maxLength={6}
            value={form.accountPrefix}
            onChange={(event) => patch({ accountPrefix: event.target.value.replace(/\D/g, '').slice(0, 6) })}
          />
        </Field>
        <Field label="Číslo účtu" htmlFor="s-account">
          <input
            id="s-account"
            className="input"
            inputMode="numeric"
            maxLength={10}
            value={form.accountNumber}
            onChange={(event) => patch({ accountNumber: event.target.value.replace(/\D/g, '').slice(0, 10) })}
          />
        </Field>
        <Field label="Banka" htmlFor="s-bank">
          <select
            id="s-bank"
            className="input"
            value={form.bankCode}
            onChange={(event) => patch({ bankCode: event.target.value })}
          >
            <option value="">Vybrat banku</option>
            {banks.map(([code, name]) => (
              <option key={code} value={code}>
                {code} · {name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field
        label="IBAN pro QR platbu"
        htmlFor="s-iban"
        hint="Počítá se sám z čísla účtu. Na faktuře se z něj skládá QR kód."
      >
        <input id="s-iban" className="input input--mono" readOnly value={ibanPreview(form)} />
      </Field>
    </section>
  );
}
