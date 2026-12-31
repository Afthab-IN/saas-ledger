import type { DeptId } from './types';

export interface Department {
  id: DeptId;
  name: string;
  headcount: number;
}

/** Cedarline Health: 162 staff across 9 clinics and a remote revenue-cycle team. */
export const DEPARTMENTS: readonly Department[] = [
  { id: 'clinical', name: 'Clinical', headcount: 78 },
  { id: 'frontdesk', name: 'Front Desk', headcount: 24 },
  { id: 'billing', name: 'Billing and Revenue Cycle', headcount: 22 },
  { id: 'care', name: 'Care Coordination', headcount: 14 },
  { id: 'hr', name: 'HR', headcount: 5 },
  { id: 'finance', name: 'Finance', headcount: 7 },
  { id: 'it', name: 'IT', headcount: 3 },
  { id: 'leadership', name: 'Leadership', headcount: 9 },
];

export const HEADCOUNT = DEPARTMENTS.reduce((n, d) => n + d.headcount, 0);

export const deptName = (id: DeptId) => DEPARTMENTS.find((d) => d.id === id)?.name ?? id;

/**
 * Split `seats` across departments in proportion to head count, using the largest-remainder method so
 * the parts always add back up to the whole.
 */
export function splitByHeadcount(seats: number, depts: readonly DeptId[]): Partial<Record<DeptId, number>> {
  const pool = DEPARTMENTS.filter((d) => depts.includes(d.id));
  const heads = pool.reduce((n, d) => n + d.headcount, 0);
  if (pool.length === 0 || heads === 0 || seats <= 0) return {};
  const raw = pool.map((d) => ({ id: d.id, exact: (seats * d.headcount) / heads }));
  const out = raw.map((r) => ({ id: r.id, n: Math.floor(r.exact), rem: r.exact - Math.floor(r.exact) }));
  let left = seats - out.reduce((n, r) => n + r.n, 0);
  for (const r of [...out].sort((a, b) => b.rem - a.rem || a.id.localeCompare(b.id))) {
    if (left <= 0) break;
    r.n += 1;
    left -= 1;
  }
  return Object.fromEntries(out.filter((r) => r.n > 0).map((r) => [r.id, r.n]));
}
