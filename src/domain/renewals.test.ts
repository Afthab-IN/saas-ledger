import { describe, expect, it } from 'vitest';
import { band, nextRenewal, renewalSentence, renewalsIcs, renewalView, upcomingRenewals } from './renewals';
import { seedSubscriptions } from './seed';
import { sub } from './testkit';

const TODAY = '2026-12-31';

describe('renewal dates', () => {
  it('rolls a monthly bill forward to the next billing date, clamping short months', () => {
    expect(nextRenewal(sub({ id: 'a', cycle: 'monthly', renewal: '2026-10-31' }), TODAY)).toBe('2026-12-31');
    expect(nextRenewal(sub({ id: 'a', cycle: 'monthly', renewal: '2026-11-30' }), '2027-01-02')).toBe(
      '2027-01-30',
    );
  });

  it('rolls a lapsed annual date forward by whole years', () => {
    expect(nextRenewal(sub({ id: 'a', renewal: '2025-03-01' }), TODAY)).toBe('2027-03-01');
  });

  it('puts renewals in 30/60/90 day bands, inclusive at the edges', () => {
    expect([0, 30, 31, 60, 61, 90, 91].map(band)).toEqual([
      'd30',
      'd30',
      'd60',
      'd60',
      'd90',
      'd90',
      'later',
    ]);
  });

  it('works out the notice deadline and whether it has passed', () => {
    const open = renewalView(sub({ id: 'a', renewal: '2027-01-28', noticeDays: 14 }), TODAY);
    expect(open).toMatchObject({
      daysToRenewal: 28,
      noticeBy: '2027-01-14',
      daysToNotice: 14,
      locked: false,
    });
    const shut = renewalView(sub({ id: 'b', renewal: '2027-01-20', noticeDays: 30 }), TODAY);
    expect(shut).toMatchObject({ noticeBy: '2026-12-21', locked: true });
    expect(renewalSentence(shut)).toBe('Notice window closed on 21 Dec 2026. It renews automatically.');
    const manual = renewalView(sub({ id: 'c', renewal: '2027-01-20', autoRenew: false }), TODAY);
    expect(manual.locked).toBe(false);
    expect(renewalSentence(manual)).toContain('unless someone renews it');
  });

  it('tracks which 90/60/30 day alerts have fired and when the next one is due', () => {
    const v = renewalView(sub({ id: 'a', renewal: '2027-02-14' }), TODAY); // 45 days out
    expect(v.alertsFired).toEqual([90, 60]);
    expect(v.nextAlert).toBe('2027-01-15');
    const far = renewalView(sub({ id: 'b', renewal: '2027-12-01' }), TODAY);
    expect(far.alertsFired).toEqual([]);
    expect(far.nextAlert).toBe('2027-09-02');
    const near = renewalView(sub({ id: 'c', renewal: '2027-01-10' }), TODAY);
    expect(near.alertsFired).toEqual([90, 60, 30]);
    expect(near.nextAlert).toBeUndefined();
  });

  it('projects the price after the expected rise', () => {
    const v = renewalView(sub({ id: 'a', unitMonthly: 1000, seatsPurchased: 10, upliftPct: 8 }), TODAY);
    expect(v.projected).toBe(129_600);
  });
});

describe('the seeded calendar', () => {
  const views = upcomingRenewals(seedSubscriptions(), TODAY);

  it('lists annual contracts only, soonest first', () => {
    expect(views.every((v) => v.sub.cycle === 'annual')).toBe(true);
    const days = views.map((v) => v.daysToRenewal);
    expect([...days].sort((a, b) => a - b)).toEqual(days);
    expect(views[0]?.sub.id).toBe('lockwell');
  });

  it('flags the two contracts whose notice window has already closed', () => {
    expect(views.filter((v) => v.locked).map((v) => v.sub.id)).toEqual(['lockwell', 'inkpath']);
  });
});

describe('calendar export', () => {
  const views = [
    renewalView(sub({ id: 'open', name: 'Tool, with comma', renewal: '2027-02-14' }), TODAY),
    renewalView(sub({ id: 'shut', renewal: '2027-01-20' }), TODAY),
  ];
  const ics = renewalsIcs(views, TODAY);

  it('writes one all-day event per open notice deadline', () => {
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain('DTSTART;VALUE=DATE:20270115');
    expect(ics).toContain('DTEND;VALUE=DATE:20270116');
    expect(ics).toContain('SUMMARY:Last day to give notice: Tool\\, with comma');
  });

  it('uses CRLF line endings as the format requires', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n');
  });
});
