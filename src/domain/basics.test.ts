import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from './csv';
import { addDays, addMonths, daysBetween, formatDate, monthLabel } from './dates';
import { annualCost, discounted, money, monthlyCost, receiptAmount } from './money';
import { DEPARTMENTS, HEADCOUNT, splitByHeadcount } from './org';
import { ledgerCsv, planCsv } from './report';
import { findSavings } from './savings';
import { seedPeople, seedSubscriptions } from './seed';
import { sub } from './testkit';

describe('money', () => {
  it('prices per seat, flat, and cancelled tools', () => {
    expect(monthlyCost(sub({ id: 'a', unitMonthly: 1599, seatsPurchased: 25 }))).toBe(39_975);
    expect(annualCost(sub({ id: 'a', pricing: 'flat', unitMonthly: 145_000, seatsPurchased: 78 }))).toBe(
      1_740_000,
    );
    expect(annualCost(sub({ id: 'a', status: 'cancelled' }))).toBe(0);
  });

  it('rounds discounts to the cent', () => {
    expect(discounted(4900, 10)).toBe(4410);
    expect(discounted(1599, 16)).toBe(1343);
  });

  it('formats dollars for people and for the receipt', () => {
    expect(money(69_269_280)).toBe('$692,693');
    expect(money(-123_456, { cents: true })).toBe('-$1,234.56');
    expect(money(500, { sign: true })).toBe('+$5');
    expect(receiptAmount(-1_142_400)).toBe('-11,424.00');
  });
});

describe('dates', () => {
  it('adds days and months, clamping the end of short months', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-12-15', 12)).toBe('2027-12-15');
    expect(daysBetween('2026-12-31', '2027-01-20')).toBe(20);
    expect(daysBetween('2027-01-20', '2026-12-31')).toBe(-20);
  });

  it('prints short, readable dates', () => {
    expect(formatDate('2027-01-08')).toBe('8 Jan 2027');
    expect(formatDate('2027-01-08', true)).toBe('8 Jan');
    expect(monthLabel('2027-06', true)).toBe('Jun 2027');
  });
});

describe('organisation', () => {
  it('has 162 staff', () => {
    expect(HEADCOUNT).toBe(162);
    expect(seedPeople()).toHaveLength(162);
    expect(new Set(seedPeople().map((p) => p.email)).size).toBe(162);
  });

  it('splits seats by head count without losing any', () => {
    const split = splitByHeadcount(37, ['clinical', 'care', 'it']);
    expect(Object.values(split).reduce((a, b) => a + b, 0)).toBe(37);
    expect(split.clinical).toBeGreaterThan(split.care ?? 0);
    expect(splitByHeadcount(0, ['it'])).toEqual({});
    expect(DEPARTMENTS).toHaveLength(8);
  });
});

describe('the seeded ledger', () => {
  const subs = seedSubscriptions();

  it('has 35 tools with unique ids and consistent seat counts', () => {
    expect(subs).toHaveLength(35);
    expect(new Set(subs.map((s) => s.id)).size).toBe(35);
    for (const s of subs) {
      expect(s.seatsAssigned).toBeLessThanOrEqual(s.seatsPurchased);
      expect(s.seatsActive).toBeLessThanOrEqual(s.seatsAssigned);
      expect(Object.values(s.seatsByDept).reduce((a, b) => a + b, 0)).toBe(s.seatsAssigned);
    }
  });

  it('never uses a real email domain', () => {
    const text = JSON.stringify(subs) + JSON.stringify(seedPeople());
    expect(text).not.toMatch(/@(?!cedarlinehealth\.example)/);
  });
});

describe('exports', () => {
  it('neutralises spreadsheet formulas and quotes awkward cells', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(toCsv(['h'], [[1]])).toBe('h\r\n1\r\n');
  });

  it('writes the ledger with dollar amounts', () => {
    const csv = ledgerCsv(seedSubscriptions());
    expect(csv.split('\r\n')).toHaveLength(37);
    expect(csv).toContain(
      'ChartWell EHR,ChartWell Systems,Clinical,Ambulatory Enterprise,Per seat,Annual,120,116,112,237600.00',
    );
  });

  it('writes the plan with each finding status', () => {
    const subs = seedSubscriptions();
    const f = findSavings(subs);
    const csv = planCsv(subs, f, new Set(['unused:scribeleaf']));
    expect(csv).toContain('ScribeLeaf,Release 8 unused seats,Unused seats,high,In plan,11424.00');
    expect(csv).toContain('SignRight,"Retire, move to InkPath",Duplicate tool,medium,Blocked,0.00');
  });
});
