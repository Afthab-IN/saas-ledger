/** Renewal dates, notice deadlines and the 90/60/30 day alert schedule. */
import { addDays, addMonths, daysBetween, formatDate } from './dates';
import { annualCost } from './money';
import type { Subscription } from './types';

export const ALERT_DAYS = [90, 60, 30] as const;

export type Band = 'd30' | 'd60' | 'd90' | 'later';

export const BAND_LABEL: Record<Band, string> = {
  d30: 'Within 30 days',
  d60: '31 to 60 days',
  d90: '61 to 90 days',
  later: 'Later this year',
};

export interface RenewalView {
  sub: Subscription;
  renewal: string;
  daysToRenewal: number;
  /** Last day to give notice to cancel or change the contract. */
  noticeBy: string;
  daysToNotice: number;
  band: Band;
  /** Auto-renews and the notice window has already closed. */
  locked: boolean;
  /** Annual cost after the expected price rise. */
  projected: number;
  /** Alert days (90/60/30) already passed for this renewal. */
  alertsFired: number[];
  /** Date of the next alert, if one is still to come. */
  nextAlert?: string;
}

/** The next renewal on or after `today`, rolling the stored date forward by the billing cycle. */
export function nextRenewal(s: Subscription, today: string): string {
  // Step from the original date each time, so 31 Oct rolls to 30 Nov and then back to 31 Dec.
  const step = s.cycle === 'monthly' ? 1 : 12;
  let date = s.renewal;
  for (let i = 1; daysBetween(today, date) < 0 && i < 600; i++) date = addMonths(s.renewal, i * step);
  return date;
}

export function band(days: number): Band {
  if (days <= 30) return 'd30';
  if (days <= 60) return 'd60';
  if (days <= 90) return 'd90';
  return 'later';
}

export function renewalView(s: Subscription, today: string): RenewalView {
  const renewal = nextRenewal(s, today);
  const daysToRenewal = daysBetween(today, renewal);
  const noticeBy = addDays(renewal, -s.noticeDays);
  const daysToNotice = daysBetween(today, noticeBy);
  const alertsFired = ALERT_DAYS.filter((d) => daysToRenewal <= d);
  const upcoming = ALERT_DAYS.find((d) => daysToRenewal > d);
  return {
    sub: s,
    renewal,
    daysToRenewal,
    noticeBy,
    daysToNotice,
    band: band(daysToRenewal),
    locked: s.autoRenew && daysToNotice < 0,
    projected: Math.round((annualCost(s) * (100 + s.upliftPct)) / 100),
    alertsFired,
    nextAlert: upcoming === undefined ? undefined : addDays(renewal, -upcoming),
  };
}

/** Annual contracts renewing in the next `horizon` days, soonest first. Monthly plans roll every month. */
export function upcomingRenewals(subs: readonly Subscription[], today: string, horizon = 365): RenewalView[] {
  return subs
    .filter((s) => s.status === 'active' && s.cycle === 'annual')
    .map((s) => renewalView(s, today))
    .filter((v) => v.daysToRenewal <= horizon)
    .sort((a, b) => a.daysToRenewal - b.daysToRenewal || a.sub.name.localeCompare(b.sub.name));
}

/** One line telling the owner what the date means. */
export function renewalSentence(v: RenewalView): string {
  if (!v.sub.autoRenew) return `Ends on ${formatDate(v.renewal)} unless someone renews it.`;
  if (v.locked) return `Notice window closed on ${formatDate(v.noticeBy)}. It renews automatically.`;
  if (v.daysToNotice === 0) return `Last day to give notice is today.`;
  return `Give notice by ${formatDate(v.noticeBy)} (${v.daysToNotice} days) to cancel or change it.`;
}

const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,');
const icsDate = (d: string) => d.replace(/-/g, '');

/** An iCalendar file with an all-day event on each notice deadline still open. */
export function renewalsIcs(views: readonly RenewalView[], stamp: string): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Cedarline Health//SaaS Ledger//EN',
    'CALSCALE:GREGORIAN',
  ];
  for (const v of views) {
    if (v.locked || !v.sub.autoRenew) continue;
    lines.push(
      'BEGIN:VEVENT',
      `UID:notice-${v.sub.id}-${icsDate(v.renewal)}@cedarlinehealth.example`,
      `DTSTAMP:${icsDate(stamp)}T000000Z`,
      `DTSTART;VALUE=DATE:${icsDate(v.noticeBy)}`,
      `DTEND;VALUE=DATE:${icsDate(addDays(v.noticeBy, 1))}`,
      `SUMMARY:${icsText(`Last day to give notice: ${v.sub.name}`)}`,
      `DESCRIPTION:${icsText(
        `${v.sub.name} (${v.sub.vendor}) renews on ${formatDate(v.renewal)}. Owner: ${v.sub.owner}.`,
      )}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
