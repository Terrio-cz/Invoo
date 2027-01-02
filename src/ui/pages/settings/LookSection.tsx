import { isAccent } from '../../../domain/invoiceAppearance';
import { More } from '../../components/More';
import { InvoicePaper } from '../../components/InvoicePaper';
import { Field } from '../../components/Field';
import { TemplatePicker } from '../../components/TemplatePicker';
import { Toggle } from '../../components/Toggle';
import { todayIso } from '../../clock';
import { useFocusAfterRemoval } from '../../useFocusAfterRemoval';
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
  const onLogoClick = useFocusAfterRemoval(() => logoInput.current?.focus({ preventScroll: true }));
  return (
    <section className="block" id="sekce-vzhled" aria-labelledby="sekce-vzhled-title" tabIndex={-1}>
      <h2 id="sekce-vzhled-title">Vzhled faktury</h2>
      <p className="field__hint">Platí pro nové faktury. Ty už vystavené se nezmění.</p>
      <TemplatePicker
        name="s-template"
        legend="Šablona"
        value={form.appearance.template}
        onChange={(template) => patchAppearance({ template })}
      />
      <div className="appearance__logo" onClick={onLogoClick}>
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
      <More
        title="Barva a řádek dole"
        note={`${form.appearance.accent ? 'Vlastní barva' : 'Barva podle šablony'}, ${form.appearance.brandFooter ? 'dole řádek „Vystaveno v Invoo“' : 'bez řádku „Vystaveno v Invoo“'}`}
      >
        <div className="appearance__accent">
          <Field
            label="Barva"
            htmlFor="s-accent"
            hint={`${form.appearance.accent ? 'Vlastní barva.' : 'Výchozí barva šablony.'} Šablona Klasik se tiskne černobíle.`}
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
        <Toggle
          checked={form.appearance.brandFooter}
          onChange={(brandFooter) => patchAppearance({ brandFooter })}
          label="Řádek „Vystaveno v Invoo“"
          hint="Malým písmem dole na faktuře."
        />
      </More>
      <figure className="appearance__preview" aria-label="Náhled vzhledu faktury">
        <InvoicePaper invoice={previewInvoice(form, todayIso())} logo={logo} />
      </figure>
    </section>
  );
}
