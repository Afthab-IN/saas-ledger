import { Link } from 'react-router-dom';
import { addDays, addMonths, daysBetween, formatDate, monthKey, monthLabel } from '../domain/dates';
import { annualCost, money, monthlyCost } from '../domain/money';
import {
  BAND_LABEL,
  renewalSentence,
  renewalsIcs,
  upcomingRenewals,
  type Band,
  type RenewalView,
} from '../domain/renewals';
import type { RenewalDecision } from '../domain/types';
import { download } from '../lib/download';
import { plural } from '../lib/labels';
import { useStore } from '../state/store';

const W = 1200;
const H = 210;
const BASE = 168;
const PAD = 16;

/** The year ahead as a strip of till roll: one stroke per renewal, its height the cash it takes. */
function Tape({ views, today }: { views: RenewalView[]; today: string }) {
  const x = (date: string) => PAD + (daysBetween(today, date) / 365) * (W - PAD * 2);
  const max = Math.max(...views.map((v) => v.projected), 1);
  const h = (amount: number) => 8 + Math.sqrt(amount / max) * 96;
  const months = Array.from({ length: 13 }, (_, i) => addMonths(`${monthKey(today)}-01`, i + 1)).filter(
    (d) => daysBetween(today, d) <= 365,
  );
  const labelled = [...views].sort((a, b) => b.projected - a.projected).slice(0, 8);
  // Lay labels out in rows above the strokes so none overlap; flip a label left near the right edge.
  const rows: number[] = [];
  const labels = new Map<string, { y: number; anchor: 'start' | 'end'; tx: number }>();
  for (const v of [...labelled].sort((a, b) => x(a.renewal) - x(b.renewal))) {
    const rx = x(v.renewal);
    const width = (v.sub.name.length + money(v.projected).length + 1) * 6.4 + 10;
    const flip = rx + width > W - PAD;
    const from = flip ? rx - width : rx;
    let r = rows.findIndex((end) => end < from);
    if (r === -1) r = rows.length;
    rows[r] = from + width;
    labels.set(v.sub.id, { y: 40 + r * 15, anchor: flip ? 'end' : 'start', tx: flip ? rx - 5 : rx + 5 });
  }
  return (
    <svg
      className="tape"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Renewals over the next 12 months. Largest: ${labelled
        .map((v) => `${v.sub.name} on ${formatDate(v.renewal)}, ${money(v.projected)}`)
        .join('; ')}.`}
    >
      {[90, 60, 30].map((d) => (
        <rect
          key={d}
          className={`zone z${d}`}
          x={x(today)}
          y={8}
          width={x(addDays(today, d)) - x(today)}
          height={BASE - 8}
        />
      ))}
      {[30, 60, 90].map((d) => (
        <text key={d} className="zone-t" x={x(addDays(today, d)) - 4} y={22} textAnchor="end">
          {d} days
        </text>
      ))}
      <line className="base" x1={PAD} x2={W - PAD} y1={BASE} y2={BASE} />
      {months.map((m) => (
        <g key={m}>
          <line className="tick" x1={x(m)} x2={x(m)} y1={BASE} y2={BASE + 6} />
          <text className="mon" x={x(m) + 4} y={BASE + 22}>
            {monthLabel(monthKey(m), m.endsWith('-01-01'))}
          </text>
        </g>
      ))}
      {views.map((v) => {
        const rx = x(v.renewal);
        const top = BASE - h(v.projected);
        const nx = Math.max(PAD, x(v.noticeBy));
        return (
          <g key={v.sub.id} className={v.locked ? 'locked' : undefined}>
            {v.sub.autoRenew && (
              <>
                <line className="notice" x1={nx} x2={rx} y1={BASE - 4} y2={BASE - 4} />
                <line className="notice-tick" x1={nx} x2={nx} y1={BASE - 9} y2={BASE + 1} />
              </>
            )}
            <line className="mark" x1={rx} x2={rx} y1={top} y2={BASE} />
            {(() => {
              const l = labels.get(v.sub.id);
              if (!l) return null;
              return (
                <>
                  {l.y + 4 < top && <line className="leader" x1={rx} x2={rx} y1={l.y + 4} y2={top} />}
                  <text className="mark-t" x={l.tx} y={l.y} textAnchor={l.anchor}>
                    {v.sub.name} {money(v.projected)}
                  </text>
                </>
              );
            })()}
          </g>
        );
      })}
    </svg>
  );
}

const DECISIONS: { id: RenewalDecision; label: string }[] = [
  { id: 'renew', label: 'Renew' },
  { id: 'renegotiate', label: 'Renegotiate' },
  { id: 'cancel', label: 'Cancel' },
];

export default function Renewals() {
  const { subs, today, renewals, setRenewal } = useStore();
  const views = upcomingRenewals(subs, today);
  const locked = views.filter((v) => v.locked);
  const due = views.reduce((n, v) => n + v.projected, 0);
  const rise = views.reduce((n, v) => n + v.projected - annualCost(v.sub), 0);
  const monthly = subs.filter((s) => s.status === 'active' && s.cycle === 'monthly');
  const bands: Band[] = ['d30', 'd60', 'd90', 'later'];

  return (
    <div className="page renewals">
      <header className="rn-head">
        <h1 className="page-title">Renewals</h1>
        <p className="rn-sum">
          {plural(views.length, 'annual contract')} renew in the next 12 months, {money(due)} after{' '}
          {money(rise)} of expected price rises.{' '}
          {locked.length > 0 && (
            <strong className="red-ink">
              {plural(locked.length, 'is', 'are')} already past the notice date.
            </strong>
          )}
        </p>
        <button
          type="button"
          className="btn-ghost"
          onClick={() =>
            download(`cedarline-notice-deadlines-${today}.ics`, renewalsIcs(views, today), 'text/calendar')
          }
        >
          Add notice deadlines to a calendar
        </button>
      </header>

      <figure className="tape-wrap paper">
        <div className="tape-scroll">
          <Tape views={views} today={today} />
        </div>
        <figcaption>
          Each stroke is a renewal, as tall as the cash it takes. The red tick is the last day to give notice;
          a stroke drawn in red has missed it. Alerts go out at 90, 60 and 30 days.
        </figcaption>
      </figure>

      {bands.map((b) => {
        const list = views.filter((v) => v.band === b);
        if (list.length === 0) return null;
        return (
          <section key={b} className="rn-band" aria-labelledby={`band-${b}`}>
            <h2 id={`band-${b}`}>
              {BAND_LABEL[b]}
              <span>{money(list.reduce((n, v) => n + v.projected, 0))}</span>
            </h2>
            <ol>
              {list.map((v) => {
                const choice = renewals[v.sub.id]?.decision;
                const [, m, d] = v.renewal.split('-');
                return (
                  <li key={v.sub.id} className={`rn-row${v.locked ? ' locked' : ''}`}>
                    <p className="rn-date" aria-label={formatDate(v.renewal)}>
                      <span className="rn-day">{Number(d)}</span>
                      <span className="rn-mon">{monthLabel(`2000-${m}`)}</span>
                    </p>
                    <div className="rn-what">
                      <h3>
                        <Link to={`/ledger/${v.sub.id}`}>{v.sub.name}</Link>
                      </h3>
                      <p className={v.locked ? 'red-ink' : undefined}>{renewalSentence(v)}</p>
                      <p className="rn-alerts">
                        {v.alertsFired.length > 0
                          ? `Alerts sent at ${v.alertsFired.join(', ')} days.`
                          : 'No alerts yet.'}{' '}
                        {v.nextAlert && `Next on ${formatDate(v.nextAlert, true)}.`} Owner: {v.sub.owner}.
                      </p>
                    </div>
                    <p className="rn-amt">
                      <span className="mono">{money(v.projected)}</span>
                      <span className="rn-rise">
                        {v.sub.upliftPct > 0
                          ? `${money(annualCost(v.sub))} now, +${v.sub.upliftPct}%`
                          : 'No rise expected'}
                      </span>
                    </p>
                    <div className="rn-decide" role="group" aria-label={`Decision for ${v.sub.name}`}>
                      {DECISIONS.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          aria-pressed={choice === d.id}
                          className={choice === d.id ? 'on' : undefined}
                          onClick={() => setRenewal(v.sub.id, choice === d.id ? null : d.id)}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}

      <section className="rn-band rn-monthly" aria-labelledby="band-monthly">
        <h2 id="band-monthly">
          Rolling monthly
          <span>{money(monthly.reduce((n, s) => n + monthlyCost(s), 0))} a month</span>
        </h2>
        <p className="rn-note">
          These bill every month and can stop at the next bill, so they never lock in. Check the statement for
          the ones that would be cheaper billed annually.
        </p>
        <ul className="rn-chips">
          {monthly.map((s) => (
            <li key={s.id}>
              <Link to={`/ledger/${s.id}`}>{s.name}</Link>
              <span className="mono">{money(monthlyCost(s))}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
