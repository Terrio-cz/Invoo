import { isValidIco } from '../../../czech/ico';
import { LIMITS } from '../../../domain/limits';
import { AresLookup } from '../../components/AresLookup';
import { Field } from '../../components/Field';
import { onEnter } from '../../onEnter';
import type { SettingsState } from './useSettings';

/** Who issues the invoices. */
export function SupplierSection({ settings }: { settings: SettingsState }) {
  const { form, patch, patchParty, ares, lookUpSupplier } = settings;
  return (
    <section className="card">
      <h2 className="card__title">Dodavatel</h2>
      <div className="grid-2">
        <Field
          label="IČO"
          htmlFor="s-ico"
          hint={form.party.ico && !isValidIco(form.party.ico) ? 'IČO neprošlo kontrolou, zkontroluj ho.' : undefined}
        >
          <input
            id="s-ico"
            className="input"
            inputMode="numeric"
            maxLength={LIMITS.text}
            value={form.party.ico}
            onChange={(event) => patchParty({ ico: event.target.value })}
            onKeyDown={(event) => onEnter(event, lookUpSupplier)}
          />
        </Field>
        <AresLookup id="s-ares" state={ares.state} onStart={lookUpSupplier} />
        <Field label="Jméno nebo název firmy" htmlFor="s-name" className="span-2">
          <input
            id="s-name"
            className="input"
            autoComplete="organization"
            maxLength={LIMITS.text}
            value={form.party.name}
            onChange={(event) => patchParty({ name: event.target.value })}
          />
        </Field>
        <Field label="Ulice a číslo" htmlFor="s-street" className="span-2">
          <input
            id="s-street"
            className="input"
            autoComplete="street-address"
            maxLength={LIMITS.text}
            value={form.party.street}
            onChange={(event) => patchParty({ street: event.target.value })}
          />
        </Field>
        <Field label="PSČ" htmlFor="s-zip">
          <input
            id="s-zip"
            className="input"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={LIMITS.text}
            value={form.party.zip}
            onChange={(event) => patchParty({ zip: event.target.value })}
          />
        </Field>
        <Field label="Město" htmlFor="s-city">
          <input
            id="s-city"
            className="input"
            autoComplete="address-level2"
            maxLength={LIMITS.text}
            value={form.party.city}
            onChange={(event) => patchParty({ city: event.target.value })}
          />
        </Field>
        <Field label="E-mail (nepovinné)" htmlFor="s-email" className="span-2">
          <input
            id="s-email"
            className="input"
            type="email"
            autoComplete="email"
            maxLength={LIMITS.text}
            value={form.email}
            onChange={(event) => patch({ email: event.target.value })}
          />
        </Field>
      </div>
    </section>
  );
}
