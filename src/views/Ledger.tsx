import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { formatDate } from '../domain/dates';
import { annualCost, money, receiptAmount } from '../domain/money';
import { nextRenewal } from '../domain/renewals';
import { ledgerCsv } from '../domain/report';
import { daysBetween } from '../domain/dates';
import type { Category, Subscription } from '../domain/types';
import { CATEGORY_ORDER } from '../components/Receipt';
import { download } from '../lib/download';
import { DATA_LABEL, missingBaa } from '../lib/labels';
import { useStore } from '../state/store';

type SortKey = 'name' | 'cost' | 'renewal' | 'usage';

const SHOW = {
  all: 'Every tool',
  savings: 'With savings found',
  phi: 'Holding patient data',
  nobaa: 'Patient data, no BAA',
  cancelled: 'Cancelled',
} as const;
type Show = keyof typeof SHOW;

function SeatBar({ s }: { s: Subscription }) {
  const p = Math.max(1, s.seatsPurchased);
  return (
    <span className="seatbar" aria-hidden="true">
      <i className="a" style={{ width: `${(s.seatsActive / p) * 100}%` }} />
      <i className="i" style={{ width: `${((s.seatsAssigned - s.seatsActive) / p) * 100}%` }} />
    </span>
  );
}

export default function Ledger() {
  const { subs, findings, today } = useStore();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const q = params.get('q') ?? '';
  const cat = (params.get('category') ?? '') as Category | '';
  const show = (params.get('show') ?? 'all') as Show;
  const sort = (params.get('sort') ?? 'cost') as SortKey;
  const dir = params.get('dir') === 'asc' ? 'asc' : 'desc';

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const withSavings = useMemo(
    () => new Set(findings.filter((f) => !f.blocked).map((f) => f.subId)),
    [findings],
  );

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = subs.filter((s) => {
      if (cat && s.category !== cat) return false;
      if (show === 'savings' && !withSavings.has(s.id)) return false;
      if (show === 'phi' && s.sensitivity !== 'phi') return false;
      if (show === 'nobaa' && !missingBaa(s)) return false;
      if (show === 'cancelled' ? s.status !== 'cancelled' : show !== 'all' && s.status === 'cancelled')
        return false;
      if (!needle) return true;
      return [s.name, s.vendor, s.owner, s.plan].some((v) => v.toLowerCase().includes(needle));
    });
    const key = (s: Subscription): number | string => {
      if (sort === 'name') return s.name.toLowerCase();
      if (sort === 'renewal') return daysBetween(today, nextRenewal(s, today));
      if (sort === 'usage') return s.seatsPurchased ? s.seatsActive / s.seatsPurchased : 1;
      return annualCost(s);
    };
    return list.sort((a, b) => {
      const x = key(a);
      const y = key(b);
      const c = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number);
      return dir === 'asc' ? c : -c;
    });
  }, [subs, q, cat, show, sort, dir, withSavings, today]);

  const total = rows.reduce((n, s) => n + annualCost(s), 0);
  const all = subs.reduce((n, s) => n + annualCost(s), 0);

  const th = (k: SortKey, label: string, className?: string) => {
    const on = sort === k;
    return (
      <th
        className={className}
        aria-sort={on ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
        scope="col"
      >
        <button
          type="button"
          className="sort"
          onClick={() => {
            const next = new URLSearchParams(params);
            next.set('sort', k);
            next.set('dir', on && dir === 'desc' ? 'asc' : on ? 'desc' : k === 'name' ? 'asc' : 'desc');
            setParams(next, { replace: true });
          }}
        >
          {label}
          <span aria-hidden="true">{on ? (dir === 'asc' ? ' \u2191' : ' \u2193') : ''}</span>
        </button>
      </th>
    );
  };

  return (
    <div className="page ledger">
      <header className="lg-head">
        <h1 className="page-title">Ledger</h1>
        <p className="lg-sum">
          {subs.filter((s) => s.status === 'active').length} subscriptions, {money(all)} a year. Every row
          opens its record.
        </p>
      </header>

      <div className="lg-tools" role="search">
        <label className="field grow">
          <span>Find</span>
          <input
            type="search"
            value={q}
            placeholder="Tool, vendor, owner or plan"
            onChange={(e) => set('q', e.target.value)}
          />
        </label>
        <label className="field">
          <span>Category</span>
          <select value={cat} onChange={(e) => set('category', e.target.value)}>
            <option value="">All categories</option>
            {CATEGORY_ORDER.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Show</span>
          <select value={show} onChange={(e) => set('show', e.target.value === 'all' ? '' : e.target.value)}>
            {(Object.keys(SHOW) as Show[]).map((k) => (
              <option key={k} value={k}>
                {SHOW[k]}
              </option>
            ))}
          </select>
        </label>
        <div className="lg-buttons">
          <Link className="btn" to="/ledger/new">
            Add a subscription
          </Link>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => download(`cedarline-saas-ledger-${today}.csv`, ledgerCsv(rows))}
          >
            Download CSV
          </button>
        </div>
      </div>

      <div className="sheet paper">
        <p className="sheet-count" aria-live="polite">
          Showing {rows.length} of {subs.length}
        </p>
        {rows.length === 0 ? (
          <div className="empty">
            <p>Nothing on the ledger matches that.</p>
            <button type="button" className="link" onClick={() => setParams({}, { replace: true })}>
              Clear the filters
            </button>
          </div>
        ) : (
          <div className="sheet-scroll">
            <table className="lg-table">
              <thead>
                <tr>
                  {th('name', 'Tool')}
                  <th scope="col">Billing</th>
                  {th('usage', 'Seats used', 'num')}
                  {th('cost', 'Per year', 'num money')}
                  {th('renewal', 'Renews')}
                  <th scope="col">Owner</th>
                  <th scope="col">Data</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const next = nextRenewal(s, today);
                  const days = daysBetween(today, next);
                  return (
                    <tr
                      key={s.id}
                      className={s.status === 'cancelled' ? 'gone' : undefined}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('a')) return;
                        navigate(`/ledger/${s.id}`);
                      }}
                    >
                      <td>
                        <Link to={`/ledger/${s.id}`} className="lg-name">
                          {s.name}
                        </Link>
                        <span className="lg-sub">
                          {s.vendor}, {s.plan}
                        </span>
                      </td>
                      <td>
                        {s.cycle === 'annual' ? 'Annual' : 'Monthly'}
                        <span className="lg-sub">
                          {s.pricing === 'seat'
                            ? `${money(s.unitMonthly, { cents: true })} a seat a month`
                            : 'Flat price'}
                        </span>
                      </td>
                      <td className="num">
                        {s.pricing === 'seat' ? (
                          <>
                            <span className="mono">
                              {s.seatsActive}/{s.seatsPurchased}
                            </span>
                            <SeatBar s={s} />
                          </>
                        ) : (
                          <span className="mono">{s.seatsActive} users</span>
                        )}
                      </td>
                      <td className="num money mono">{receiptAmount(annualCost(s))}</td>
                      <td>
                        {s.status === 'cancelled' ? (
                          'Cancelled'
                        ) : (
                          <>
                            {formatDate(next)}
                            <span className="lg-sub">{days === 0 ? 'today' : `in ${days} days`}</span>
                          </>
                        )}
                      </td>
                      <td>{s.owner}</td>
                      <td className={missingBaa(s) ? 'flag' : undefined}>
                        {DATA_LABEL[s.sensitivity]}
                        {missingBaa(s) && <span className="lg-sub">No BAA</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={3}>
                    Total of {rows.length} shown
                  </th>
                  <td className="num money mono">{receiptAmount(total)}</td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
