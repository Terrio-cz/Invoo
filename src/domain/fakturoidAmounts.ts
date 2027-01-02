import type { VatRate, VatTreatment } from './invoice';
import { parseCents, roundHalfAway } from './money';
import { includedVatCents } from './vatPrice';

export interface FakturoidAmounts {
  /** The cells as the file has them. */
  subtotal: string;
  total: string;
  rounding: string;
  vat: string;
  reverseCharge: boolean;
  vatPayer: boolean;
  /** Whether the customer has a valid Czech DIČ. */
  czechCustomer: boolean;
  /** DUZP, a real ISO date. */
  taxDate: string;
}

/** What the invoice gets: its base with one VAT treatment and, only when not zero, the rounding of the total. */
export interface FakturoidBase {
  baseCents: number;
  /** Only when VAT comes out of the sum including it and not by adding it to the base: that sum, the price to keep. */
  withVatCents?: number;
  vatRate: VatTreatment;
  roundingCents: number;
  /** 12 % follows from the amounts alone, which 21 % and 0 % mixed at 4 : 3 give too. */
  unconfirmedRate: boolean;
}

export type AmountsResult = FakturoidBase | { skip: string };

export const SKIP_AMOUNT = {
  unreadable: 'Faktury s částkou, kterou nejde přečíst',
  notPositive: 'Dobropisy a faktury s nulovou částkou',
  rounding: 'Faktury se zaokrouhlením, které nejde přesně převzít',
  noDic: 'Faktury s DPH, na kterých chybí tvoje DIČ',
  reverseCharge: 'Faktury s přenesenou daňovou povinností bez českého DIČ odběratele nebo s chybnou daní',
  mixed: 'Faktury s více sazbami DPH nebo s DPH, které nejde přesně převzít',
  oldRate: (rate: number) => `Faktury se starší sazbou DPH ${rate} %, kterou Invoo nemá`,
} as const;

/** The rates Invoo knows and the past ones, with the days they were valid between (until: exclusive). */
const CURRENT: readonly { rate: VatRate; from: string }[] = [
  { rate: 21, from: '2013-01-01' },
  { rate: 12, from: '2024-01-01' },
  { rate: 0, from: '' },
];
const PAST = [
  { rate: 15, from: '2013-01-01', until: '2024-01-01' },
  { rate: 10, from: '2015-01-01', until: '2024-01-01' },
];
const NAMED_RATES = [0, 10, 12, 15, 21];
/** How far VAT taken out of a price with VAT can be from VAT added to its rounded base. */
const PAST_RATE_CENTS = 2;

function vatOf(baseCents: number, rate: number): number {
  return Number(roundHalfAway(BigInt(baseCents) * BigInt(rate), 100n));
}

/**
 * The amounts of one row as Invoo can state them to the haléř, or why it cannot. The file has no VAT breakdown and what
 * its Subtotal does with the rounding is not documented, so both readings are tried and a rate is accepted only when it
 * gives exactly the VAT of the document, added to the base or else taken out of the sum with VAT. A mix of rates is
 * never guessed, nor is one of two bases or rates that both fit.
 */
export function fakturoidAmounts(row: FakturoidAmounts): AmountsResult {
  const subtotal = parseCents(row.subtotal);
  const total = parseCents(row.total);
  const rounding = row.rounding === '' ? 0 : parseCents(row.rounding);
  if (subtotal === null || total === null || rounding === null) return { skip: SKIP_AMOUNT.unreadable };
  if (total <= 0) return { skip: SKIP_AMOUNT.notPositive };
  if (rounding !== 0 && (total % 100 !== 0 || Math.abs(rounding) > 100)) return { skip: SKIP_AMOUNT.rounding };

  const readings = [...new Set([subtotal, subtotal - rounding])].map((baseCents) => ({
    baseCents,
    vatCents: total - rounding - baseCents,
  }));
  const untaxed = readings.find(({ vatCents }) => vatCents === 0);
  const stated = parseCents(row.vat.replace(/%$/, ''));
  /** The Vat column is either a rate or an amount; it can only rule a rate out. */
  const contradicts = (rate: number, vatCents: number) =>
    stated !== null && stated !== vatCents && stated !== rate * 100 && NAMED_RATES.includes(stated / 100);

  if (row.reverseCharge) {
    if (!row.vatPayer || !row.czechCustomer || !untaxed) return { skip: SKIP_AMOUNT.reverseCharge };
    return {
      baseCents: untaxed.baseCents,
      vatRate: 'reverseCharge',
      roundingCents: rounding,
      unconfirmedRate: false,
    };
  }
  if (!row.vatPayer) {
    if (!untaxed) return { skip: SKIP_AMOUNT.noDic };
    // A non-payer's document states no VAT, whatever the Vat column holds.
    return { baseCents: untaxed.baseCents, vatRate: 0, roundingCents: rounding, unconfirmedRate: false };
  }

  const rates = CURRENT.filter(({ from }) => row.taxDate >= from);
  const fits = readings.flatMap(({ baseCents, vatCents }) =>
    rates.flatMap(({ rate }) => {
      const withVatCents = baseCents + vatCents;
      const added = vatOf(baseCents, rate) === vatCents;
      if (contradicts(rate, vatCents) || !(added || includedVatCents(withVatCents, rate) === vatCents)) return [];
      // The column equal to both the rate and the amount proves neither.
      const confirmed = stated === rate * 100 && stated !== vatCents;
      return [{ baseCents, rate, confirmed, ...(added ? {} : { withVatCents }) }];
    }),
  );
  // VAT taken out of a small rounded total fits by chance too, so it counts only when VAT added to a base does not.
  const ranked = [fits.filter((fit) => fit.confirmed), fits.filter((fit) => fit.withVatCents === undefined), fits];
  const [fit, another] = ranked.find((group) => group.length > 0) ?? [];
  if (fit && another) return { skip: SKIP_AMOUNT.mixed };
  if (fit) {
    const { rate, confirmed: isConfirmed, ...amounts } = fit;
    return { ...amounts, vatRate: rate, roundingCents: rounding, unconfirmedRate: rate === 12 && !isConfirmed };
  }
  const near = ({ rate }: { rate: number }) =>
    readings.some(
      ({ baseCents, vatCents }) =>
        Math.abs(vatOf(baseCents, rate) - vatCents) <= PAST_RATE_CENTS && !contradicts(rate, vatCents),
    );
  const past = PAST.filter(({ from, until }) => row.taxDate >= from && row.taxDate < until).find(near);
  return { skip: past ? SKIP_AMOUNT.oldRate(past.rate) : SKIP_AMOUNT.mixed };
}
