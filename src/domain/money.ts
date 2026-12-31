import type { Subscription } from './types';

/** Monthly run rate in cents. Cancelled tools cost nothing. */
export function monthlyCost(
  s: Pick<Subscription, 'pricing' | 'unitMonthly' | 'seatsPurchased' | 'status'>,
): number {
  if (s.status === 'cancelled') return 0;
  return s.pricing === 'seat' ? s.unitMonthly * s.seatsPurchased : s.unitMonthly;
}

export function annualCost(
  s: Pick<Subscription, 'pricing' | 'unitMonthly' | 'seatsPurchased' | 'status'>,
): number {
  return monthlyCost(s) * 12;
}

export function totalAnnual(subs: readonly Subscription[]): number {
  return subs.reduce((sum, s) => sum + annualCost(s), 0);
}

/** Apply a percentage discount to a cents amount, rounding to the cent. */
export function discounted(cents: number, pct: number): number {
  return Math.round((cents * (100 - pct)) / 100);
}

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "$12,480" (whole dollars) or "$12,480.00" with `cents`. Negative amounts print as "-$12,480". */
export function money(cents: number, opts: { cents?: boolean; sign?: boolean } = {}): string {
  const fmt = opts.cents ? exact : whole;
  const abs = fmt.format(Math.abs(cents) / 100);
  if (cents < 0) return `-$${abs}`;
  return `${opts.sign && cents > 0 ? '+' : ''}$${abs}`;
}

/** Receipt style: digits only, two decimals, "-" in front of credits. */
export function receiptAmount(cents: number): string {
  const abs = exact.format(Math.abs(cents) / 100);
  return cents < 0 ? `-${abs}` : abs;
}
