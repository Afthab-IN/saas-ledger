/**
 * The savings finder. Every finding is derived from the ledger, and every saving is measured by
 * simulating the plan, so the lines on the statement always add up to the difference between the
 * bill before and after (no double counting when two findings touch the same tool).
 */
import { annualCost, discounted, totalAnnual } from './money';
import type { Finding, FindingKind, Subscription } from './types';

/** Order findings are applied in. Seat cuts come before price changes so discounts apply last. */
export const KIND_ORDER: readonly FindingKind[] = ['retire', 'unused', 'idle', 'downgrade', 'annual'];

/** Assigned seats with no sign-in we leave alone: 5% of active users, at least one seat. */
export const idleBuffer = (active: number) => Math.max(1, Math.ceil(active * 0.05));

/** Share of assigned users who must be active before we suggest committing to a year. */
export const STABLE_USAGE = 0.75;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function findSavings(subs: readonly Subscription[]): Finding[] {
  const active = subs.filter((s) => s.status === 'active');
  const standardOf = new Map<string, Subscription>();
  for (const s of active) for (const cap of s.standardFor) if (!standardOf.has(cap)) standardOf.set(cap, s);

  const findings: Finding[] = [];
  /** Spare seats on a standard tool held back for people moving over from a retired duplicate. */
  const reserved = new Map<string, number>();
  const retiring = new Set<string>();

  // 1. Duplicates: a tool whose every capability is already covered by the chosen standard tool.
  for (const s of active) {
    if (s.standardFor.length > 0 || s.provides.length === 0) continue;
    const covers = s.provides.map((cap) => standardOf.get(cap));
    if (covers.some((c) => !c || c.id === s.id)) continue;
    const survivor = covers[0] as Subscription;
    const blocked =
      s.sensitivity === 'phi' && !survivor.baa
        ? `${survivor.name} has no Business Associate Agreement, and ${s.name} holds patient information. Sign a BAA with ${survivor.vendor} first.`
        : undefined;
    const movers = Math.max(0, s.seatsActive - s.sharedUsers);
    let extra = 0;
    if (survivor.pricing === 'seat') {
      const spare = Math.max(
        0,
        survivor.seatsPurchased - survivor.seatsAssigned - (reserved.get(survivor.id) ?? 0),
      );
      const fromSpare = Math.min(spare, movers);
      extra = movers - fromSpare;
      if (!blocked) reserved.set(survivor.id, (reserved.get(survivor.id) ?? 0) + fromSpare);
    }
    if (!blocked) retiring.add(s.id);
    const who =
      movers === 0
        ? `All ${plural(s.seatsActive, 'active user')} already have ${survivor.name}.`
        : `${plural(movers, 'active user')} would move to ${survivor.name}${
            extra > 0 ? `, which needs ${plural(extra, 'more seat')}` : ''
          }.`;
    findings.push({
      id: `retire:${s.id}`,
      kind: 'retire',
      subId: s.id,
      survivorId: survivor.id,
      seats: extra,
      confidence: 'medium',
      why: `Cedarline already standardised on ${survivor.name} for ${s.provides.join(' and ')}. ${who}`,
      action: `Cancel ${s.name} at renewal and move its users to ${survivor.name}.`,
      blocked,
    });
  }

  for (const s of active) {
    if (retiring.has(s.id)) continue; // everything else on a retiring tool is moot
    const hold = reserved.get(s.id) ?? 0;
    let seats = s.seatsPurchased;

    if (s.pricing === 'seat') {
      // 2. Seats paid for and never assigned.
      const unused = Math.max(0, s.seatsPurchased - Math.max(s.seatsAssigned, s.minSeats) - hold);
      if (unused > 0) {
        seats -= unused;
        findings.push({
          id: `unused:${s.id}`,
          kind: 'unused',
          subId: s.id,
          seats: unused,
          confidence: 'high',
          why: `${s.seatsPurchased} seats are paid for and ${s.seatsAssigned} are assigned.${
            hold > 0
              ? ` ${plural(hold, 'spare seat is', 'spare seats are')} kept for people moving over from a retired tool.`
              : ''
          }${s.minSeats > s.seatsAssigned ? ` The contract floor is ${s.minSeats}.` : ''}`,
          action: `Reduce the seat count by ${unused}${s.cycle === 'annual' ? ' at renewal' : ''}.`,
        });
      }

      // 3. Seats assigned to people who have not signed in for 30 days.
      const buffer = idleBuffer(s.seatsActive);
      const floor = s.minSeats + hold;
      const idle = Math.min(s.seatsAssigned - s.seatsActive - buffer, seats - floor);
      if (idle > 0) {
        seats -= idle;
        findings.push({
          id: `idle:${s.id}`,
          kind: 'idle',
          subId: s.id,
          seats: idle,
          confidence: 'medium',
          why: `${s.seatsAssigned - s.seatsActive} of ${s.seatsAssigned} assigned people have not signed in for 30 days. ${plural(buffer, 'seat is', 'seats are')} kept as a buffer.`,
          action: `Ask managers to confirm, then take back ${plural(idle, 'seat')}.`,
        });
      }
    }

    // 4. A premium tier nobody uses the premium part of.
    if (s.downgrade && !s.premiumUsed && s.downgrade.unitMonthly < s.unitMonthly) {
      findings.push({
        id: `downgrade:${s.id}`,
        kind: 'downgrade',
        subId: s.id,
        seats: 0,
        confidence: 'medium',
        why: `Nobody has used ${s.downgrade.premium} in 90 days, and that is the only difference from ${s.downgrade.plan}.`,
        action: `Move from ${s.plan} to ${s.downgrade.plan}.`,
      });
    }

    // 5. Monthly billing on a tool people use steadily.
    const usage = s.seatsAssigned > 0 ? s.seatsActive / s.seatsAssigned : 0;
    if (s.cycle === 'monthly' && s.annualDiscountPct > 0 && usage >= STABLE_USAGE) {
      findings.push({
        id: `annual:${s.id}`,
        kind: 'annual',
        subId: s.id,
        seats: 0,
        confidence: 'high',
        why: `${Math.round(usage * 100)}% of assigned people use it every month, and ${s.vendor} takes ${s.annualDiscountPct}% off for annual billing.`,
        action: `Switch to annual billing at the next bill.`,
      });
    }
  }

  const pos = new Map(subs.map((s, i) => [s.id, i]));
  return findings.sort(
    (a, b) =>
      (pos.get(a.subId) ?? 0) - (pos.get(b.subId) ?? 0) ||
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind),
  );
}

/** The ledger as it would look with the chosen findings carried out. Blocked findings are skipped. */
export function applyPlan(
  subs: readonly Subscription[],
  findings: readonly Finding[],
  applied: ReadonlySet<string>,
): Subscription[] {
  const next = new Map(subs.map((s) => [s.id, { ...s }]));
  for (const f of findings) {
    if (!applied.has(f.id) || f.blocked) continue;
    const s = next.get(f.subId);
    if (!s || s.status === 'cancelled') continue;
    switch (f.kind) {
      case 'retire': {
        s.status = 'cancelled';
        const survivor = f.survivorId ? next.get(f.survivorId) : undefined;
        if (survivor) survivor.seatsPurchased += f.seats;
        break;
      }
      case 'unused':
        s.seatsPurchased -= f.seats;
        break;
      case 'idle':
        s.seatsPurchased -= f.seats;
        s.seatsAssigned -= f.seats;
        break;
      case 'downgrade':
        if (s.downgrade) {
          s.plan = s.downgrade.plan;
          s.unitMonthly = s.downgrade.unitMonthly;
        }
        break;
      case 'annual':
        s.cycle = 'annual';
        s.unitMonthly = discounted(s.unitMonthly, s.annualDiscountPct);
        s.annualDiscountPct = 0;
        break;
    }
  }
  return subs.map((s) => next.get(s.id) as Subscription);
}

export interface PlanLine {
  finding: Finding;
  /** Cents a year this line takes off the bill, given the lines above it. */
  saving: number;
}

export interface Plan {
  before: number;
  after: number;
  lines: PlanLine[];
}

/**
 * The applied findings as statement lines. Each line is measured against the plan so far, so the lines
 * telescope: their sum is exactly `before - after`.
 */
export function planLines(
  subs: readonly Subscription[],
  findings: readonly Finding[],
  applied: ReadonlySet<string>,
): Plan {
  const before = totalAnnual(subs);
  const taken = new Set<string>();
  let running = before;
  const lines: PlanLine[] = [];
  for (const f of findings) {
    if (!applied.has(f.id) || f.blocked) continue;
    taken.add(f.id);
    const cost = totalAnnual(applyPlan(subs, findings, taken));
    lines.push({ finding: f, saving: running - cost });
    running = cost;
  }
  return { before, after: running, lines };
}

/** What adding one more finding to the current plan would save, per year. */
export function marginalSaving(
  subs: readonly Subscription[],
  findings: readonly Finding[],
  applied: ReadonlySet<string>,
  id: string,
): number {
  const without = new Set(applied);
  without.delete(id);
  const withIt = new Set(without).add(id);
  return totalAnnual(applyPlan(subs, findings, without)) - totalAnnual(applyPlan(subs, findings, withIt));
}

/** Everything the finder could take off the bill if every unblocked finding were carried out. */
export function potentialSaving(subs: readonly Subscription[], findings: readonly Finding[]): number {
  const all = new Set(findings.filter((f) => !f.blocked).map((f) => f.id));
  return totalAnnual(subs) - totalAnnual(applyPlan(subs, findings, all));
}

/** Short statement label for a finding, e.g. "Release 4 unused seats". */
export function findingTitle(f: Finding, subs: readonly Subscription[]): string {
  const s = subs.find((x) => x.id === f.subId);
  const survivor = subs.find((x) => x.id === f.survivorId);
  switch (f.kind) {
    case 'retire':
      return `Retire, move to ${survivor?.name ?? 'the standard tool'}`;
    case 'unused':
      return `Release ${plural(f.seats, 'unused seat')}`;
    case 'idle':
      return `Reclaim ${plural(f.seats, 'idle seat')}`;
    case 'downgrade':
      return `Move to ${s?.downgrade?.plan ?? 'a lower'} plan`;
    case 'annual':
      return `Bill annually, ${s?.annualDiscountPct ?? 0}% off`;
  }
}

export const KIND_LABEL: Record<FindingKind, string> = {
  retire: 'Duplicate tool',
  unused: 'Unused seats',
  idle: 'Idle seats',
  downgrade: 'Plan too big',
  annual: 'Billing cycle',
};

/** Annual cost of a single tool after the plan, for per-tool views. */
export function toolCostAfter(
  subs: readonly Subscription[],
  findings: readonly Finding[],
  applied: ReadonlySet<string>,
  id: string,
): number {
  const s = applyPlan(subs, findings, applied).find((x) => x.id === id);
  return s ? annualCost(s) : 0;
}
