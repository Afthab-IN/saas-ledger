/** Turning the edit form into a valid subscription, with plain-English errors. */
import { DEPARTMENTS, splitByHeadcount } from './org';
import { allocate } from './spend';
import type { Category, Cycle, DeptId, Sensitivity, Subscription } from './types';

export interface Draft {
  name: string;
  vendor: string;
  category: Category;
  plan: string;
  pricing: 'seat' | 'flat';
  price: string;
  cycle: Cycle;
  discount: string;
  purchased: string;
  assigned: string;
  active: string;
  minSeats: string;
  renewal: string;
  autoRenew: boolean;
  notice: string;
  uplift: string;
  owner: string;
  ownerDept: DeptId;
  sensitivity: Sensitivity;
  baa: boolean;
  premiumUsed: boolean;
  notes: string;
}

export type Errors = Partial<Record<keyof Draft, string>>;

export function draftFrom(s?: Subscription): Draft {
  return {
    name: s?.name ?? '',
    vendor: s?.vendor ?? '',
    category: s?.category ?? 'Operations',
    plan: s?.plan ?? '',
    pricing: s?.pricing ?? 'seat',
    price: s ? (s.unitMonthly / 100).toFixed(2) : '',
    cycle: s?.cycle ?? 'annual',
    discount: String(s?.annualDiscountPct ?? 0),
    purchased: String(s?.seatsPurchased ?? ''),
    assigned: String(s?.seatsAssigned ?? ''),
    active: String(s?.seatsActive ?? ''),
    minSeats: String(s?.minSeats ?? 0),
    renewal: s?.renewal ?? '',
    autoRenew: s?.autoRenew ?? true,
    notice: String(s?.noticeDays ?? 30),
    uplift: String(s?.upliftPct ?? 0),
    owner: s?.owner ?? '',
    ownerDept: s?.ownerDept ?? 'it',
    sensitivity: s?.sensitivity ?? 'internal',
    baa: s?.baa ?? false,
    premiumUsed: s?.premiumUsed ?? false,
    notes: s?.notes ?? '',
  };
}

export const slugify = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'tool';

function int(v: string): number | undefined {
  if (!/^\d+$/.test(v.trim())) return undefined;
  return Number(v.trim());
}

/** Keep each department's share of seats when the assigned count changes. */
export function rescaleSeats(
  current: Partial<Record<DeptId, number>>,
  assigned: number,
  fallback: DeptId,
): Partial<Record<DeptId, number>> {
  const ids = DEPARTMENTS.map((d) => d.id);
  const weights = ids.map((id) => current[id] ?? 0);
  if (!weights.some((w) => w > 0)) return splitByHeadcount(assigned, [fallback]);
  const parts = allocate(assigned, weights);
  return Object.fromEntries(ids.map((id, i) => [id, parts[i] ?? 0]).filter(([, n]) => (n as number) > 0));
}

export function parseDraft(
  d: Draft,
  base: Subscription | undefined,
  takenIds: ReadonlySet<string>,
): { ok: true; sub: Subscription } | { ok: false; errors: Errors } {
  const e: Errors = {};
  if (d.name.trim().length < 2) e.name = 'Give the tool a name.';
  if (!d.vendor.trim()) e.vendor = 'Who is the vendor?';
  if (!d.owner.trim()) e.owner = 'Every tool needs an owner who answers for it.';
  const price = Number(d.price);
  if (d.price.trim() === '' || !Number.isFinite(price) || price < 0) e.price = 'Enter a price of 0 or more.';
  const purchased = int(d.purchased);
  const assigned = int(d.assigned);
  const active = int(d.active);
  const minSeats = int(d.minSeats);
  if (purchased === undefined) e.purchased = 'Whole number of seats.';
  if (assigned === undefined) e.assigned = 'Whole number of seats.';
  else if (purchased !== undefined && assigned > purchased)
    e.assigned = `Can not assign more than the ${purchased} seats paid for.`;
  if (active === undefined) e.active = 'Whole number of people.';
  else if (assigned !== undefined && active > assigned)
    e.active = `Can not be more than the ${assigned} assigned.`;
  if (minSeats === undefined) e.minSeats = 'Whole number, 0 if there is no floor.';
  else if (purchased !== undefined && d.pricing === 'seat' && minSeats > purchased)
    e.minSeats = 'The floor can not be above the seats paid for.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.renewal) || Number.isNaN(Date.parse(d.renewal)))
    e.renewal = 'Pick the next renewal date.';
  const notice = int(d.notice);
  if (notice === undefined || notice > 365) e.notice = 'Days of notice, 0 to 365.';
  const uplift = Number(d.uplift);
  if (!Number.isFinite(uplift) || uplift < 0 || uplift > 100) e.uplift = 'A percentage from 0 to 100.';
  const discount = Number(d.discount);
  if (!Number.isFinite(discount) || discount < 0 || discount >= 100)
    e.discount = 'A percentage from 0 to 99.';
  const id = base?.id ?? slugify(d.name);
  if (!base && takenIds.has(id)) e.name = 'A tool with that name is already on the ledger.';
  if (Object.keys(e).length > 0) return { ok: false, errors: e };

  const assignedN = assigned as number;
  const seatsByDept =
    base && base.seatsAssigned === assignedN
      ? base.seatsByDept
      : rescaleSeats(base?.seatsByDept ?? {}, assignedN, d.ownerDept);
  const sub: Subscription = {
    id,
    name: d.name.trim(),
    vendor: d.vendor.trim(),
    category: d.category,
    plan: d.plan.trim() || 'Standard',
    pricing: d.pricing,
    unitMonthly: Math.round(price * 100),
    cycle: d.cycle,
    annualDiscountPct: d.cycle === 'monthly' ? discount : 0,
    seatsPurchased: purchased as number,
    seatsAssigned: assignedN,
    seatsActive: active as number,
    minSeats: minSeats as number,
    renewal: d.renewal,
    autoRenew: d.autoRenew,
    noticeDays: notice as number,
    upliftPct: uplift,
    owner: d.owner.trim(),
    ownerDept: d.ownerDept,
    sensitivity: d.sensitivity,
    baa: d.baa,
    provides: base?.provides ?? [id],
    standardFor: base?.standardFor ?? [id],
    sharedUsers: base?.sharedUsers ?? 0,
    seatsByDept,
    downgrade: base?.downgrade,
    premiumUsed: d.premiumUsed,
    signIns: base?.signIns ?? [],
    status: base?.status ?? 'active',
    notes: d.notes.trim(),
  };
  return { ok: true, sub };
}
