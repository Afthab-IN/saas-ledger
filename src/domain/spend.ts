/** Who the bill belongs to, what it costs per person, and when the cash goes out. */
import { addMonths, monthKey } from './dates';
import { annualCost, monthlyCost } from './money';
import { DEPARTMENTS } from './org';
import type { DeptId, Subscription } from './types';

/**
 * Split `total` cents across weights so the parts add up exactly (largest remainder). Zero weights get
 * nothing; if every weight is zero the result is all zeros.
 */
export function allocate(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + Math.max(0, b), 0);
  if (sum === 0) return weights.map(() => 0);
  const exact = weights.map((w) => (total * Math.max(0, w)) / sum);
  const out = exact.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => ({ i, rem: e - Math.floor(e) }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    out[i] = (out[i] ?? 0) + 1;
    left -= 1;
  }
  return out;
}

export interface DeptSpend {
  id: DeptId | 'unassigned';
  name: string;
  headcount: number;
  annual: number;
  perHead: number;
}

/**
 * Annual spend per department. Per-seat tools are charged to the departments holding the seats; seats
 * nobody holds go to "Paid for, not assigned". Flat-priced tools are split by the same seat weights.
 */
export function spendByDept(subs: readonly Subscription[]): DeptSpend[] {
  const totals = new Map<DeptId | 'unassigned', number>();
  const add = (k: DeptId | 'unassigned', v: number) => totals.set(k, (totals.get(k) ?? 0) + v);
  for (const s of subs) {
    const cost = annualCost(s);
    if (cost === 0) continue;
    const ids = DEPARTMENTS.map((d) => d.id);
    const weights = ids.map((id) => s.seatsByDept[id] ?? 0);
    const hasWeights = weights.some((w) => w > 0);
    if (s.pricing === 'seat' && s.seatsPurchased > 0) {
      const assigned = Math.min(s.seatsAssigned, s.seatsPurchased);
      const assignedCost = Math.round((cost * assigned) / s.seatsPurchased);
      add('unassigned', cost - assignedCost);
      if (hasWeights) allocate(assignedCost, weights).forEach((v, i) => add(ids[i] as DeptId, v));
      else add(s.ownerDept, assignedCost);
    } else if (hasWeights) {
      allocate(cost, weights).forEach((v, i) => add(ids[i] as DeptId, v));
    } else {
      add(s.ownerDept, cost);
    }
  }
  const rows: DeptSpend[] = DEPARTMENTS.map((d) => {
    const annual = totals.get(d.id) ?? 0;
    return {
      id: d.id,
      name: d.name,
      headcount: d.headcount,
      annual,
      perHead: Math.round(annual / d.headcount),
    };
  });
  const un = totals.get('unassigned') ?? 0;
  if (un > 0)
    rows.push({ id: 'unassigned', name: 'Paid for, not assigned', headcount: 0, annual: un, perHead: 0 });
  return rows.sort((a, b) => b.annual - a.annual);
}

export interface ForecastMonth {
  month: string;
  total: number;
  /** Annual contracts billed this month. */
  renewals: { id: string; name: string; amount: number }[];
}

/**
 * Cash out for the `months` calendar months after `today`. Monthly plans bill every month; annual
 * contracts bill once, in their renewal month, at the new price after the expected rise.
 */
export function forecast(subs: readonly Subscription[], today: string, months = 12): ForecastMonth[] {
  const first = addMonths(`${monthKey(today)}-01`, 1);
  const out: ForecastMonth[] = Array.from({ length: months }, (_, i) => ({
    month: monthKey(addMonths(first, i)),
    total: 0,
    renewals: [],
  }));
  const byKey = new Map(out.map((m) => [m.month, m]));
  for (const s of subs) {
    if (s.status !== 'active') continue;
    if (s.cycle === 'monthly') {
      for (const m of out) m.total += monthlyCost(s);
      continue;
    }
    // Annual: bill on each renewal inside the window (at most once a year).
    let date = s.renewal;
    for (let i = 1; monthKey(date) < (out[0]?.month ?? '') && i < 100; i++)
      date = addMonths(s.renewal, 12 * i);
    const m = byKey.get(monthKey(date));
    if (m) {
      const amount = Math.round((annualCost(s) * (100 + s.upliftPct)) / 100);
      m.total += amount;
      m.renewals.push({ id: s.id, name: s.name, amount });
    }
  }
  for (const m of out) m.renewals.sort((a, b) => b.amount - a.amount);
  return out;
}

export interface CategorySpend {
  category: string;
  annual: number;
  tools: number;
}

export function spendByCategory(subs: readonly Subscription[]): CategorySpend[] {
  const map = new Map<string, CategorySpend>();
  for (const s of subs) {
    if (s.status !== 'active') continue;
    const row = map.get(s.category) ?? { category: s.category, annual: 0, tools: 0 };
    row.annual += annualCost(s);
    row.tools += 1;
    map.set(s.category, row);
  }
  return [...map.values()].sort((a, b) => b.annual - a.annual);
}
