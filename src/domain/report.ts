/** Exports: CSV for spreadsheets and a JSON evidence file for auditors. */
import { toCsv } from './csv';
import { annualCost } from './money';
import { deptName } from './org';
import { findingTitle, KIND_LABEL, marginalSaving, planLines } from './savings';
import type { DiscoveredApp } from './shadow';
import type { Finding, ShadowDecision, Subscription } from './types';

const dollars = (cents: number) => (cents / 100).toFixed(2);

export const SENSITIVITY_LABEL = {
  phi: 'Patient data (PHI)',
  confidential: 'Confidential',
  internal: 'Internal',
  public: 'Public',
} as const;

export function ledgerCsv(subs: readonly Subscription[]): string {
  return toCsv(
    [
      'Tool',
      'Vendor',
      'Category',
      'Plan',
      'Pricing',
      'Billing',
      'Seats purchased',
      'Seats assigned',
      'Active in 30 days',
      'Annual cost (USD)',
      'Next renewal',
      'Notice days',
      'Auto-renews',
      'Owner',
      'Owning department',
      'Data',
      'BAA signed',
      'Status',
    ],
    subs.map((s) => [
      s.name,
      s.vendor,
      s.category,
      s.plan,
      s.pricing === 'seat' ? 'Per seat' : 'Flat',
      s.cycle === 'annual' ? 'Annual' : 'Monthly',
      s.seatsPurchased,
      s.seatsAssigned,
      s.seatsActive,
      dollars(annualCost(s)),
      s.renewal,
      s.noticeDays,
      s.autoRenew ? 'Yes' : 'No',
      s.owner,
      deptName(s.ownerDept),
      SENSITIVITY_LABEL[s.sensitivity],
      s.baa ? 'Yes' : 'No',
      s.status === 'active' ? 'Active' : 'Cancelled',
    ]),
  );
}

export function planCsv(
  subs: readonly Subscription[],
  findings: readonly Finding[],
  applied: ReadonlySet<string>,
): string {
  const plan = planLines(subs, findings, applied);
  const inPlan = new Map(plan.lines.map((l) => [l.finding.id, l.saving]));
  return toCsv(
    ['Tool', 'Finding', 'Type', 'Confidence', 'Status', 'Saving per year (USD)', 'Action', 'Why'],
    findings.map((f) => {
      const s = subs.find((x) => x.id === f.subId);
      const status = f.blocked ? 'Blocked' : inPlan.has(f.id) ? 'In plan' : 'Not taken';
      const saving = f.blocked ? 0 : (inPlan.get(f.id) ?? marginalSaving(subs, findings, applied, f.id));
      return [
        s?.name ?? f.subId,
        findingTitle(f, subs),
        KIND_LABEL[f.kind],
        f.confidence,
        status,
        dollars(saving),
        f.blocked ?? f.action,
        f.why,
      ];
    }),
  );
}

export function shadowCsv(
  apps: readonly DiscoveredApp[],
  decisions: ReadonlyMap<string, ShadowDecision>,
): string {
  return toCsv(
    [
      'App',
      'Publisher',
      'Verified',
      'Risk',
      'Score',
      'People',
      'Departments',
      'Permissions',
      'First seen',
      'Decision',
    ],
    apps.map((a) => [
      a.name,
      a.publisher,
      a.verified ? 'Yes' : 'No',
      a.level,
      a.score,
      a.users.length,
      a.depts.map(deptName).join('; '),
      a.scopes.join(' '),
      a.firstSeen,
      decisions.get(a.key) ?? 'Needs review',
    ]),
  );
}
