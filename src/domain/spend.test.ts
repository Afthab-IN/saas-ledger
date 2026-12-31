import { describe, expect, it } from 'vitest';
import { annualCost, monthlyCost, totalAnnual } from './money';
import { allocate, forecast, spendByCategory, spendByDept } from './spend';
import { seedSubscriptions } from './seed';
import { sub } from './testkit';

describe('allocate', () => {
  it('splits cents so the parts add back up exactly', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(1, [5, 5])).toEqual([1, 0]);
    expect(allocate(999, [0, 3, 0])).toEqual([0, 999, 0]);
    expect(allocate(50, [0, 0])).toEqual([0, 0]);
  });
});

describe('spend by department', () => {
  it('charges seats to the departments that hold them and the rest to "not assigned"', () => {
    const rows = spendByDept([
      sub({
        id: 'a',
        seatsPurchased: 10,
        seatsAssigned: 8,
        seatsByDept: { clinical: 6, it: 2 },
        unitMonthly: 1000,
      }),
    ]);
    const get = (id: string) => rows.find((r) => r.id === id)?.annual;
    expect(get('clinical')).toBe(72_000);
    expect(get('it')).toBe(24_000);
    expect(get('unassigned')).toBe(24_000);
  });

  it('charges a tool with no seat split to its owning department', () => {
    const rows = spendByDept([sub({ id: 'a', pricing: 'flat', seatsByDept: {}, ownerDept: 'finance' })]);
    expect(rows.find((r) => r.id === 'finance')?.annual).toBe(12_000);
  });

  it('adds up to the whole bill on the seeded ledger', () => {
    const subs = seedSubscriptions();
    const rows = spendByDept(subs);
    expect(rows.reduce((n, r) => n + r.annual, 0)).toBe(totalAnnual(subs));
    expect(rows[0]?.id).toBe('clinical');
  });

  it('works out a cost per head', () => {
    const rows = spendByDept([sub({ id: 'a', seatsByDept: { it: 10 } })]);
    expect(rows.find((r) => r.id === 'it')).toMatchObject({ annual: 120_000, headcount: 3, perHead: 40_000 });
  });
});

describe('cash-out forecast', () => {
  it('bills monthly plans every month and annual contracts once, at the raised price', () => {
    const months = forecast(
      [
        sub({ id: 'm', cycle: 'monthly', unitMonthly: 100, seatsPurchased: 1 }),
        sub({ id: 'y', renewal: '2027-03-15', unitMonthly: 1000, seatsPurchased: 1, upliftPct: 10 }),
        sub({ id: 'x', status: 'cancelled', renewal: '2027-04-01' }),
      ],
      '2026-12-31',
    );
    expect(months.map((m) => m.month)).toEqual([
      '2027-01',
      '2027-02',
      '2027-03',
      '2027-04',
      '2027-05',
      '2027-06',
      '2027-07',
      '2027-08',
      '2027-09',
      '2027-10',
      '2027-11',
      '2027-12',
    ]);
    expect(months[0]?.total).toBe(100);
    expect(months[2]?.total).toBe(100 + 13_200);
    expect(months[2]?.renewals).toEqual([{ id: 'y', name: 'y', amount: 13_200 }]);
    expect(months[3]?.total).toBe(100);
  });

  it('rolls a renewal date that has passed into next year', () => {
    const months = forecast(
      [sub({ id: 'y', renewal: '2026-05-01', unitMonthly: 100, seatsPurchased: 1 })],
      '2026-12-31',
    );
    expect(months.find((m) => m.month === '2027-05')?.total).toBe(1200);
  });

  it('covers every seeded tool once over the year', () => {
    const subs = seedSubscriptions();
    const year = forecast(subs, '2026-12-31').reduce((n, m) => n + m.total, 0);
    const expected = subs.reduce(
      (n, s) =>
        n +
        (s.cycle === 'monthly'
          ? monthlyCost(s) * 12
          : Math.round((annualCost(s) * (100 + s.upliftPct)) / 100)),
      0,
    );
    expect(year).toBe(expected);
  });
});

describe('spend by category', () => {
  it('groups active tools and sorts the biggest first', () => {
    const rows = spendByCategory(seedSubscriptions());
    expect(rows[0]?.category).toBe('Clinical');
    expect(rows.reduce((n, r) => n + r.tools, 0)).toBe(35);
  });
});
