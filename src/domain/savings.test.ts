import { describe, expect, it } from 'vitest';
import { annualCost, totalAnnual } from './money';
import { createRng } from './prng';
import {
  applyPlan,
  findingTitle,
  findSavings,
  idleBuffer,
  marginalSaving,
  planLines,
  potentialSaving,
} from './savings';
import { seedSubscriptions } from './seed';
import { sub } from './testkit';

const ids = (subs: Parameters<typeof findSavings>[0]) => findSavings(subs).map((f) => f.id);

describe('unused seats', () => {
  it('finds seats paid for and never assigned', () => {
    const f = findSavings([sub({ id: 'a', seatsPurchased: 30, seatsAssigned: 22, seatsActive: 22 })]);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ id: 'unused:a', seats: 8, confidence: 'high' });
  });

  it('never cuts below the contract floor', () => {
    const f = findSavings([
      sub({ id: 'a', seatsPurchased: 30, seatsAssigned: 22, seatsActive: 22, minSeats: 25 }),
    ]);
    expect(f[0]?.seats).toBe(5);
    expect(f[0]?.why).toContain('The contract floor is 25');
  });

  it('ignores flat-priced tools, where seats cost nothing', () => {
    expect(findSavings([sub({ id: 'a', pricing: 'flat', seatsPurchased: 30, seatsAssigned: 5 })])).toEqual(
      [],
    );
  });

  it('says "at renewal" for annual contracts only', () => {
    const [annual] = findSavings([sub({ id: 'a', seatsPurchased: 12, cycle: 'annual' })]);
    const [monthly] = findSavings([sub({ id: 'b', seatsPurchased: 12, cycle: 'monthly' })]);
    expect(annual?.action).toContain('at renewal');
    expect(monthly?.action).not.toContain('at renewal');
  });
});

describe('idle seats', () => {
  it('keeps a 5% buffer of active users, at least one seat', () => {
    expect(idleBuffer(0)).toBe(1);
    expect(idleBuffer(20)).toBe(1);
    expect(idleBuffer(21)).toBe(2);
    expect(idleBuffer(151)).toBe(8);
  });

  it('reclaims assigned seats nobody used, minus the buffer', () => {
    const f = findSavings([sub({ id: 'a', seatsPurchased: 40, seatsAssigned: 40, seatsActive: 30 })]);
    expect(f.map((x) => [x.id, x.seats])).toEqual([['idle:a', 8]]);
  });

  it('stops at the contract floor after unused seats are gone', () => {
    const f = findSavings([
      sub({ id: 'a', seatsPurchased: 30, seatsAssigned: 22, seatsActive: 14, minSeats: 20 }),
    ]);
    // 30 - 22 = 8 unused; then only 2 more can go before hitting 20.
    expect(f.map((x) => [x.kind, x.seats])).toEqual([
      ['unused', 8],
      ['idle', 2],
    ]);
  });
});

describe('duplicate tools', () => {
  const standard = sub({
    id: 'suite',
    provides: ['video', 'chat'],
    standardFor: ['video', 'chat'],
    seatsPurchased: 100,
    seatsAssigned: 95,
    seatsActive: 95,
    baa: true,
  });

  it('retires a tool whose every capability has a chosen standard', () => {
    const f = findSavings([
      standard,
      sub({ id: 'vid', provides: ['video'], seatsActive: 4, sharedUsers: 4 }),
    ]);
    expect(f.find((x) => x.subId === 'vid')).toMatchObject({ kind: 'retire', survivorId: 'suite', seats: 0 });
  });

  it('keeps a tool that does something the standard does not', () => {
    const f = findSavings([standard, sub({ id: 'vid', provides: ['video', 'webinars'] })]);
    expect(f.some((x) => x.kind === 'retire')).toBe(false);
  });

  it('holds spare seats on the survivor for movers, so they are not also counted as unused', () => {
    const f = findSavings([
      standard,
      sub({ id: 'vid', provides: ['video'], seatsActive: 7, sharedUsers: 4 }),
    ]);
    // 3 movers take 3 of the 5 spare seats; only 2 are really unused.
    expect(f.find((x) => x.id === 'unused:suite')?.seats).toBe(2);
    expect(f.find((x) => x.id === 'retire:vid')?.seats).toBe(0);
  });

  it('buys extra seats on the survivor when the spare ones run out, and nets them off', () => {
    const subs = [standard, sub({ id: 'vid', provides: ['video'], seatsActive: 9, sharedUsers: 0 })];
    const f = findSavings(subs);
    const retire = f.find((x) => x.id === 'retire:vid');
    expect(retire?.seats).toBe(4);
    expect(f.some((x) => x.id === 'unused:suite')).toBe(false);
    // vid costs 10 seats x $10 x 12 = $1,200; 4 more seats on the suite cost $480.
    expect(marginalSaving(subs, f, new Set(), 'retire:vid')).toBe(120_000 - 48_000);
  });

  it('blocks moving patient data to a tool without a BAA', () => {
    const noBaa = { ...standard, baa: false };
    const f = findSavings([noBaa, sub({ id: 'vid', provides: ['video'], sensitivity: 'phi' })]);
    const retire = f.find((x) => x.kind === 'retire');
    expect(retire?.blocked).toMatch(/no Business Associate Agreement/);
    // A blocked retirement leaves the tool in place, so its own seat findings still count.
    const subs = [noBaa, sub({ id: 'vid', provides: ['video'], sensitivity: 'phi', seatsPurchased: 14 })];
    expect(ids(subs)).toContain('unused:vid');
    expect(totalAnnual(applyPlan(subs, findSavings(subs), new Set(['retire:vid'])))).toBe(totalAnnual(subs));
  });

  it('gives a retiring tool no other findings', () => {
    const f = findSavings([
      standard,
      sub({
        id: 'vid',
        provides: ['video'],
        seatsPurchased: 40,
        seatsAssigned: 20,
        seatsActive: 2,
        sharedUsers: 2,
      }),
    ]);
    expect(f.filter((x) => x.subId === 'vid').map((x) => x.kind)).toEqual(['retire']);
  });
});

describe('plan and billing changes', () => {
  it('suggests a downgrade only when nobody uses the premium features', () => {
    const d = { plan: 'Lite', unitMonthly: 600, premium: 'reports' };
    expect(ids([sub({ id: 'a', downgrade: d })])).toEqual(['downgrade:a']);
    expect(ids([sub({ id: 'a', downgrade: d, premiumUsed: true })])).toEqual([]);
  });

  it('suggests annual billing only when usage is steady', () => {
    const base = { cycle: 'monthly' as const, annualDiscountPct: 10, seatsAssigned: 20, seatsPurchased: 20 };
    expect(ids([sub({ id: 'a', ...base, seatsActive: 15 })])).toContain('annual:a');
    expect(ids([sub({ id: 'a', ...base, seatsActive: 14 })])).not.toContain('annual:a');
    expect(ids([sub({ id: 'a', ...base, annualDiscountPct: 0, seatsActive: 20 })])).toEqual([]);
  });

  it('applies the annual discount on top of a downgrade, not the old price', () => {
    const s = sub({
      id: 'a',
      cycle: 'monthly',
      annualDiscountPct: 10,
      unitMonthly: 4900,
      seatsPurchased: 3,
      seatsAssigned: 3,
      seatsActive: 3,
      downgrade: { plan: 'Starter', unitMonthly: 2500, premium: 'x' },
    });
    const f = findSavings([s]);
    const after = applyPlan([s], f, new Set(f.map((x) => x.id)))[0];
    expect(after).toMatchObject({ unitMonthly: 2250, cycle: 'annual', plan: 'Starter' });
  });
});

describe('the statement adds up', () => {
  const subs = seedSubscriptions();
  const findings = findSavings(subs);

  it('telescopes: the lines always sum to the bill before minus the bill after', () => {
    const rng = createRng(7);
    for (let trial = 0; trial < 40; trial++) {
      const applied = new Set(findings.filter(() => rng.chance(0.5)).map((f) => f.id));
      const plan = planLines(subs, findings, applied);
      const sum = plan.lines.reduce((n, l) => n + l.saving, 0);
      expect(sum).toBe(plan.before - plan.after);
      expect(plan.after).toBe(totalAnnual(applyPlan(subs, findings, applied)));
      for (const l of plan.lines) expect(l.saving).toBeGreaterThanOrEqual(0);
    }
  });

  it('the sum of naive per-finding savings would overstate the plan', () => {
    const all = new Set(findings.map((f) => f.id));
    const naive = findings.reduce((n, f) => n + marginalSaving(subs, findings, new Set(), f.id), 0);
    const real = potentialSaving(subs, findings);
    expect(real).toBe(planLines(subs, findings, all).before - planLines(subs, findings, all).after);
    expect(naive).toBeGreaterThan(real);
  });

  it('a marginal saving is exactly what applying it changes', () => {
    const applied = new Set(['unused:scribeleaf', 'downgrade:lockwell']);
    for (const f of findings) {
      const m = marginalSaving(subs, findings, applied, f.id);
      const withIt = new Set(applied).add(f.id);
      const without = new Set(applied);
      without.delete(f.id);
      expect(m).toBe(
        totalAnnual(applyPlan(subs, findings, without)) - totalAnnual(applyPlan(subs, findings, withIt)),
      );
    }
  });

  it('does not change the ledger it was given', () => {
    const before = JSON.stringify(subs);
    applyPlan(subs, findings, new Set(findings.map((f) => f.id)));
    expect(JSON.stringify(subs)).toBe(before);
  });

  it('finds the seeded stories', () => {
    const byId = new Map(findings.map((f) => [f.id, f]));
    expect(byId.get('retire:dropbin')).toMatchObject({ survivorId: 'm365', blocked: undefined });
    expect(byId.get('retire:signright')?.blocked).toContain('InkPath has no Business Associate Agreement');
    // Two Huddlepost contractors take two of Microsoft 365's four spare seats.
    expect(byId.get('unused:m365')?.seats).toBe(2);
    expect(byId.get('unused:scribeleaf')?.seats).toBe(8);
    expect(byId.get('idle:scribeleaf')?.seats).toBe(7);
    expect(potentialSaving(subs, findings)).toBe(8_485_608);
    expect(totalAnnual(subs)).toBe(69_269_280);
  });

  it('titles read as plain actions', () => {
    const t = (id: string) =>
      findingTitle(
        findings.find((f) => f.id === id)!,
        subs,
      );
    expect(t('unused:ledgerline')).toBe('Release 1 unused seat');
    expect(t('idle:scribeleaf')).toBe('Reclaim 7 idle seats');
    expect(t('retire:meetspace')).toBe('Retire, move to Microsoft 365 E3');
    expect(t('downgrade:ticketry')).toBe('Move to Starter plan');
    expect(t('annual:rotapoint')).toBe('Bill annually, 10% off');
  });

  it('retiring a tool zeroes its cost', () => {
    const after = applyPlan(subs, findings, new Set(['retire:dropbin']));
    expect(annualCost(after.find((s) => s.id === 'dropbin')!)).toBe(0);
  });
});
