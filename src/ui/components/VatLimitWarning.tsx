import { useMemo } from 'react';
import type { Invoice } from '../../domain/invoice';
import { formatCzk, formatCzkRound } from '../../domain/money';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { VAT_LIMITS, vatLimitWarning } from '../../domain/vatTurnover';
import { toHash } from '../router';

interface VatLimitWarningProps {
  invoices: Invoice[];
  profile: SupplierProfile | null;
  today: string;
}

/** On the list, a non-payer's turnover near or over the VAT limit; last year's excess is said before this year's. */
export function VatLimitWarning({ invoices, profile, today }: VatLimitWarningProps) {
  const warned = useMemo(() => vatLimitWarning(invoices, profile, today), [invoices, profile, today]);
  if (!warned) return null;
  const { year, cents, state } = warned;

  return (
    <p className="container notice vat-limit">
      {state === 'near' ? 'Blížíš se limitu pro DPH.' : 'Limit pro DPH je překročený.'} Za rok {year} máš obrat{' '}
      {formatCzk(cents)}, limit je {formatCzkRound(VAT_LIMITS.turnoverCents)}.{' '}
      <a href={toHash({ name: 'prehledy' })}>Co to pro mě znamená</a>
    </p>
  );
}
