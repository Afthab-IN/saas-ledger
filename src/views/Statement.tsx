import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { formatDate } from '../domain/dates';
import { annualCost, money, receiptAmount } from '../domain/money';
import { renewalSentence, upcomingRenewals } from '../domain/renewals';
import { planCsv } from '../domain/report';
import { marginalSaving } from '../domain/savings';
import { spendByDept } from '../domain/spend';
import { Offers } from '../components/Offers';
import { Receipt } from '../components/Receipt';
import { SeatStrip } from '../components/SeatStrip';
import { Ticker } from '../components/Ticker';
import { DATA_LABEL, missingBaa, plural } from '../lib/labels';
import { download } from '../lib/download';
import { useStore } from '../state/store';

const dollars = (n: number) => money(n);

export function Statement() {
  const store = useStore();
  const { subs, byId, findings, applied, plan, potential, discovery, today, welcomeHidden } = store;
  const [params, setParams] = useSearchParams();
  const [showOffers, setShowOffers] = useState(true);

  // Default to the tool with the most money on the table, so the margin note is never empty.
  const biggest = useMemo(() => {
    const none = new Set<string>();
    const per = new Map<string, number>();
    for (const f of findings)
      if (!f.blocked) per.set(f.subId, (per.get(f.subId) ?? 0) + marginalSaving(subs, findings, none, f.id));
    return [...per.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? subs[0]?.id ?? '';
  }, [subs, findings]);
  const explicit = params.get('tool');
  const selectedId = explicit && byId.has(explicit) ? explicit : biggest;
  const selected = byId.get(selectedId);

  const select = (id: string) => {
    const next = new URLSearchParams(params);
    next.set('tool', id);
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const closeSheet = () => {
    const next = new URLSearchParams(params);
    next.delete('tool');
    setParams(next, { replace: true, preventScrollReset: true });
  };

  const usable = findings.filter((f) => !f.blocked);
  const taken = plan.before - plan.after;
  const safe = usable.filter((f) => f.confidence === 'high').map((f) => f.id);
  const active = subs.filter((s) => s.status === 'active').length;

  const views = upcomingRenewals(subs, today);
  const nextNotice = views
    .filter((v) => v.sub.autoRenew && !v.locked)
    .sort((a, b) => a.daysToNotice - b.daysToNotice)[0];
  const locked = views.filter((v) => v.locked);
  const high = discovery.apps.filter((a) => a.level === 'high');
  const unassigned = spendByDept(subs).find((r) => r.id === 'unassigned')?.annual ?? 0;

  return (
    <div className="statement">
      <section className="st-copy" aria-labelledby="st-title">
        <p className="st-kicker">Software statement, Cedarline Health</p>
        <h1 id="st-title" className="st-title">
          <span className="st-fig">{money(plan.before)}</span>
          <span className="st-line">a year on {active} software tools.</span>
        </h1>
        <p className="st-claim">
          <span className="st-fig red">{money(potential)}</span>
          <span className="st-line">of it can come back.</span>
        </p>

        <div
          className="tally"
          aria-label={`${plan.lines.length} of ${usable.length} savings in the plan`}
          role="img"
        >
          {usable.map((f) => (
            <i key={f.id} className={applied.has(f.id) ? 'on' : undefined} />
          ))}
        </div>
        <p className="tally-cap" aria-live="polite">
          {plan.lines.length === 0 ? (
            <>No savings taken yet. Tick a grey line on the receipt to take one.</>
          ) : (
            <>
              <Ticker value={taken} format={dollars} className="red-ink" /> a year from{' '}
              {plural(plan.lines.length, 'saving')} in the plan.
            </>
          )}
        </p>

        <div className="st-actions">
          <button
            type="button"
            className="btn"
            onClick={() => store.setApplied([...new Set([...applied, ...safe])])}
            disabled={safe.every((id) => applied.has(id))}
          >
            Take the safe ones
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => store.setApplied([])}
            disabled={plan.lines.length === 0}
          >
            Clear the plan
          </button>
        </div>
        <p className="st-exports">
          <button type="button" className="link" onClick={() => window.print()}>
            Print the statement
          </button>
          <button
            type="button"
            className="link"
            onClick={() => download(`cedarline-savings-plan-${today}.csv`, planCsv(subs, findings, applied))}
          >
            Download the plan (CSV)
          </button>
          <label className="check">
            <input type="checkbox" checked={showOffers} onChange={(e) => setShowOffers(e.target.checked)} />
            Show savings not taken
          </label>
        </p>

        {!welcomeHidden && (
          <aside className="welcome" aria-label="How to read this">
            <p>
              A year of software bills for a fictional clinic group, printed as one receipt. Grey lines are
              savings the ledger found. Tick one and it prints in red, and the total adds up again.
            </p>
            <button type="button" className="link" onClick={() => store.hideWelcome(true)}>
              Got it
            </button>
          </aside>
        )}

        <ul className="signals">
          {nextNotice && (
            <li>
              <Link to="/renewals">
                <span className="sig-k">Next notice deadline</span>
                <span className="sig-v">
                  {nextNotice.sub.name}, {formatDate(nextNotice.noticeBy, true)}
                </span>
                <span className="sig-n">
                  {plural(nextNotice.daysToNotice, 'day')} left
                  {locked.length > 0 ? `. ${plural(locked.length, 'contract')} already past notice.` : '.'}
                </span>
              </Link>
            </li>
          )}
          <li>
            <Link to="/unlisted">
              <span className="sig-k">Apps nobody bought</span>
              <span className="sig-v">
                {discovery.apps.length} found, {high.length} high risk
              </span>
              <span className="sig-n">From {discovery.total} sign-in consents in 90 days.</span>
            </Link>
          </li>
          <li>
            <Link to="/spend">
              <span className="sig-k">Paid for, not assigned</span>
              <span className="sig-v">{money(unassigned)} a year</span>
              <span className="sig-n">Seats nobody holds, across every tool.</span>
            </Link>
          </li>
        </ul>
      </section>

      <section className="st-receipt" aria-label="Receipt">
        <Receipt selected={selectedId} onSelect={select} showOffers={showOffers} />
        <div className="display" aria-hidden="true">
          <span>
            Taken{' '}
            <Ticker
              value={-taken}
              format={(n) => receiptAmount(n)}
              className={taken ? 'red-ink' : undefined}
            />
          </span>
          <span>
            Total <Ticker value={plan.after} format={(n) => receiptAmount(n)} />
          </span>
        </div>
      </section>

      {selected && (
        <aside className={`note${explicit ? ' open' : ''}`} aria-label={`Notes on ${selected.name}`}>
          <div className="note-in">
            <button type="button" className="note-close" onClick={closeSheet}>
              Close
            </button>
            <h2 className="note-title">{selected.name}</h2>
            <p className="note-sub">
              {selected.vendor}, {selected.plan} plan
            </p>
            {selected.pricing === 'seat' ? (
              <SeatStrip sub={selected} />
            ) : (
              <p className="note-flat">
                Flat price. {selected.seatsActive} of {selected.seatsAssigned} users active this month.
              </p>
            )}
            <dl className="note-facts">
              <div>
                <dt>Costs</dt>
                <dd>
                  {money(annualCost(selected))} a year, billed{' '}
                  {selected.cycle === 'annual' ? 'yearly' : 'monthly'}
                </dd>
              </div>
              <div>
                <dt>Renews</dt>
                <dd>
                  {(() => {
                    const v = views.find((x) => x.sub.id === selected.id);
                    return v ? renewalSentence(v) : 'Rolls monthly. Cancel at any bill.';
                  })()}
                </dd>
              </div>
              <div>
                <dt>Owner</dt>
                <dd>{selected.owner}</dd>
              </div>
              <div>
                <dt>Data</dt>
                <dd className={missingBaa(selected) ? 'warn' : undefined}>
                  {DATA_LABEL[selected.sensitivity]}
                  {selected.sensitivity === 'phi' && (selected.baa ? ', BAA signed' : ', no BAA signed')}
                </dd>
              </div>
            </dl>
            <h3 className="note-h">Savings on this tool</h3>
            <Offers findings={findings.filter((f) => f.subId === selected.id)} />
            <Link className="note-more" to={`/ledger/${selected.id}`}>
              Open the full record
            </Link>
          </div>
        </aside>
      )}
    </div>
  );
}
