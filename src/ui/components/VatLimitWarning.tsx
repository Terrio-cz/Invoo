import { useMemo } from 'react';
import type { Invoice } from '../../domain/invoice';
import { formatCzk, formatCzkRound } from '../../domain/money';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { VAT_LIMITS, vatTurnover } from '../../domain/vatTurnover';
import { toHash } from '../router';

interface VatLimitWarningProps {
  invoices: Invoice[];
  profile: SupplierProfile | null;
  today: string;
}

/** On the list, a non-payer's turnover near or over the VAT limit; last year's excess is said before this year's. */
export function VatLimitWarning({ invoices, profile, today }: VatLimitWarningProps) {
  const ico = profile && !profile.vatPayer ? profile.party.ico : null;
  const turnover = useMemo(() => (ico === null ? null : vatTurnover(invoices, ico, today)), [invoices, ico, today]);
  if (!turnover) return null;
  const { current, previousOver } = turnover;
  if (!previousOver && current.state === 'below') return null;
  const { year, cents, state } = previousOver ?? current;

  return (
    <p className="container notice vat-limit">
      {state === 'near' ? 'Blížíš se limitu pro DPH.' : 'Limit pro DPH je překročený.'} Za rok {year} máš obrat{' '}
      {formatCzk(cents)}, limit je {formatCzkRound(VAT_LIMITS.turnoverCents)}.{' '}
      <a href={toHash({ name: 'prehledy' })}>Co to pro mě znamená</a>
    </p>
  );
}
