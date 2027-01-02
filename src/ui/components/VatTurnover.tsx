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
        {cents === VAT_LIMITS.turnoverCents
          ? 'Obrat dosáhl limitu, ale zatím ho nepřekročil.'
          : `Obrat je blízko limitu, zbývá ${rest}.`}{' '}
        Když ho do konce roku překročí, budeš od 1. ledna {year + 1} plátcem DPH. Nad {IMMEDIATE} se jím stáváš hned
        následující den.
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
        : `Podle faktur v Invoo obrat za rok ${year} (${turnover}) překročil ${IMMEDIATE}. Plátcem DPH jsi ode dne po překročení, pokud ses jím nestal dřív.`}{' '}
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
  heading: Heading = 'h3',
}: {
  invoices: Invoice[];
  profile: SupplierProfile | null;
  today: string;
  /** The level under what it stands in. */
  heading?: 'h2' | 'h3';
}) {
  if (!profile || profile.vatPayer) return null;
  const { current, previousOver, undatedCount } = vatTurnover(invoices, profile.party.ico, today);

  return (
    <div className="vat-turnover">
      <Heading>Obrat a limit pro DPH</Heading>
      <p>
        Rok {current.year}: <strong>{formatCzk(current.cents)}</strong> z limitu {LIMIT}.
      </p>
      <div className="gauge" aria-hidden="true">
        <i
          data-state={current.state}
          style={{ width: `${Math.max(0, Math.min(100, (current.cents / VAT_LIMITS.turnoverCents) * 100))}%` }}
        />
      </div>
      {previousOver && <PreviousStatus {...previousOver} />}
      {previousOver && current.state !== 'below' && (
        <p>
          Pokud tvůj loňský obrat podle zákona limit nepřekročil (třeba kvůli plněním, která se do něj nezapočítávají),
          sleduj letošní obrat:
        </p>
      )}
      {(!previousOver || current.state !== 'below') && <CurrentStatus {...current} />}
      {invoices.some((invoice) => invoice.creditOf) && (
        <p>
          Dobropis snižuje obrat roku, do kterého patří jeho faktura. Jestli obrat limit překročil dřív, ověř si to s
          účetní.
        </p>
      )}
      <p className="vat-turnover__note">
        Orientační přehled, ne daňová rada. Počítají se faktury z Invoo podle data vystavení a bez DPH, kromě těch s
        jiným IČO dodavatele, než máš v nastavení. Zákon o DPH (§ 4a a § 6) počítá uskutečněná plnění, i ta mimo Invoo,
        a některá vynechává. Jiná pravidla platí, když máš jen plnění bez nároku na odpočet daně (§ 6 odst. 3), nebo ti
        registraci zrušili kvůli ukončení činnosti (§ 6 odst. 4).
        {undatedCount > 0 && ` Bez data vystavení, a tedy mimo výpočet: ${czechPlural(undatedCount, INVOICES)}.`}
      </p>
    </div>
  );
}
