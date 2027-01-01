import { isAccent } from '../../../domain/invoiceAppearance';
import { InvoicePaper } from '../../components/InvoicePaper';
import { Field } from '../../components/Field';
import { TemplatePicker } from '../../components/TemplatePicker';
import { Toggle } from '../../components/Toggle';
import { todayIso } from '../../clock';
import { useLinkedFile } from '../../linkedFileContext';
import { logoStays } from '../../linkedFileText';
import { previewInvoice } from '../../previewInvoice';
import type { SettingsState } from './useSettings';

// The colour picker shows the Invoo orange while no accent is chosen.
const DEFAULT_ACCENT = '#ff5b1f';

/** How new invoices look. */
export function LookSection({ settings }: { settings: SettingsState }) {
  const { form, logo, logoError, logoInput, pickLogo, removeLogo, patchAppearance } = settings;
  const file = useLinkedFile();
  return (
    <section className="card">
      <h2 className="card__title">Vzhled faktury</h2>
      <p className="field__hint">
        Platí pro nové faktury. Každá uložená faktura si vzhled pamatuje, změna tady ji nezmění.
      </p>
      <TemplatePicker
        name="s-template"
        legend="Šablona"
        value={form.appearance.template}
        onChange={(template) => patchAppearance({ template })}
      />
      <div className="appearance__accent">
        <Field
          label="Barva zvýraznění"
          htmlFor="s-accent"
          hint={`${form.appearance.accent ? 'Vlastní barva.' : 'Výchozí barva šablony.'} Barví jen plochy, text na nich zůstane čitelný. Klasik se tiskne černobíle.`}
        >
          <input
            id="s-accent"
            className="input input--color"
            type="color"
            value={form.appearance.accent ?? DEFAULT_ACCENT}
            onChange={(event) => {
              const accent = event.target.value.toLowerCase();
              if (isAccent(accent)) patchAppearance({ accent });
            }}
          />
        </Field>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          disabled={form.appearance.accent === null}
          onClick={() => patchAppearance({ accent: null })}
        >
          Výchozí barva
        </button>
      </div>
      <div className="appearance__logo">
        <span className="field__label">Logo (nepovinné)</span>
        <div className="appearance__logo-row">
          {logo ? (
            <img className="appearance__logo-thumb" src={logo} alt="Vybrané logo" />
          ) : (
            <span className="appearance__logo-none">Bez loga</span>
          )}
          <input
            ref={logoInput}
            id="s-logo"
            className="visually-hidden file-input"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-describedby="s-logo-hint"
            aria-invalid={logoError ? true : undefined}
            onChange={(event) => void pickLogo(event.target.files?.[0])}
          />
          <label className="btn btn--outline btn--sm" htmlFor="s-logo">
            {logo ? 'Změnit logo' : 'Vybrat logo'}
          </label>
          {logo ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={removeLogo}>
              Odebrat logo
            </button>
          ) : null}
        </div>
        {logoError ? (
          <p className="field__hint field__hint--error" id="s-logo-hint" role="alert">
            {logoError}
          </p>
        ) : (
          <p className="field__hint" id="s-logo-hint">
            PNG, JPEG nebo WebP do 5 MB, zmenší se samo. {logoStays(file.drive !== null)}
          </p>
        )}
      </div>
      <Toggle
        checked={form.appearance.brandFooter}
        onChange={(brandFooter) => patchAppearance({ brandFooter })}
        label="Patička Vystaveno v Invoo"
        hint="Malý řádek „Vystaveno v Invoo · invoo.cz“ dole na faktuře."
      />
      <figure className="appearance__preview" aria-label="Náhled vzhledu faktury">
        <InvoicePaper invoice={previewInvoice(form, todayIso())} logo={logo} />
      </figure>
    </section>
  );
}
