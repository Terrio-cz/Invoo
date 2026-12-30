import type { Invoice } from '../../domain/invoice';
import { formatCzk, formatCzkRound } from '../../domain/money';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { VAT_LIMITS, vatTurnover, type YearTurnover } from '../../domain/vatTurnover';
import { czechPlural, INVOICES } from '../czechPlural';

const LIMIT = formatCzkRound(VAT_LIMITS.turnoverCents);
const IMMEDIATE = formatCzkRound(VAT_LIMITS.immediateCents);

function CurrentStatus({ year, cents, state }: YearTurnover) {
  const rest = formatCzk(VAT_LIMITS.turnoverCents - cents);
  if (state === 'below') return <p>Do limitu zbývá {rest}.</p>;
  if (state === 'near') {
    return (
      <p className="notice">
        Obrat je blízko limitu, zbývá {rest}. Když ho do konce roku překročí, budeš od 1. ledna {year + 1} plátcem DPH.
        Nad {IMMEDIATE} se jím stáváš hned následující den.
      </p>
    );
  }
  return (
    <p className="notice notice--error">
      {state === 'over'
        ? `Podle faktur v Invoo obrat překročil limit ${LIMIT}. Plátcem DPH budeš od 1. ledna ${year + 1}, nebo už ode dne po překročení, když si o to včas požádáš. Přihlášku k registraci podej do 10 pracovních dnů od překročení. Nad ${IMMEDIATE} se plátcem stáváš hned následující den.`
        : `Podle faktur v Invoo obrat překročil ${IMMEDIATE}. Plátcem DPH jsi ode dne po překročení. Přihlášku k registraci podej do 10 pracovních dnů od překročení.`}
    </p>
  );
}

function PreviousStatus({ year, cents, state }: YearTurnover) {
  const turnover = formatCzk(cents);
  return (
    <p className="notice notice--error">
      {state === 'over'
        ? `Podle faktur v Invoo obrat za rok ${year} (${turnover}) překročil limit ${LIMIT}. Plátcem DPH jsi od 1. ledna ${year + 1}, pokud ses jím nestal dřív.`
        : `Podle faktur v Invoo obrat za rok ${year} (${turnover}) překročil ${IMMEDIATE}. Plátcem DPH jsi ode dne po překročení.`}{' '}
      Přihláška k registraci se podává do 10 pracovních dnů od překročení. Po registraci přepni v nastavení na plátce
      DPH.
    </p>
  );
}

/** A non-payer's turnover of the calendar year against the limits for VAT registration. */
export function VatTurnover({
  invoices,
  profile,
  today,
}: {
  invoices: Invoice[];
  profile: SupplierProfile | null;
  today: string;
}) {
  if (!profile || profile.vatPayer) return null;
  const { current, previousOver, undatedCount } = vatTurnover(invoices, profile.party.ico, today);

  return (
    <div className="vat-turnover">
      <h3 className="stats-panel__subtitle">Obrat a limit pro DPH</h3>
      <p>
        Rok {current.year}: <strong>{formatCzk(current.cents)}</strong> z limitu {LIMIT}.
      </p>
      {previousOver ? <PreviousStatus {...previousOver} /> : <CurrentStatus {...current} />}
      <p className="vat-turnover__note">
        Orientační přehled, ne daňová rada. Počítají se jen faktury z Invoo pod tvým IČO, podle data vystavení a bez
        DPH. Zákon (§ 4a a § 6 zákona o DPH) počítá uskutečněná plnění, i ta mimo Invoo, a některá vynechává.
        {undatedCount > 0 && ` Bez data vystavení, a tedy mimo výpočet: ${czechPlural(undatedCount, INVOICES)}.`}
      </p>
    </div>
  );
}
