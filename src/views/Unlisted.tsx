import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { addMonths, formatDate } from '../domain/dates';
import { slugify } from '../domain/edit';
import { deptName, splitByHeadcount } from '../domain/org';
import { shadowCsv } from '../domain/report';
import { ago, PHI_DEPTS, scopeInfo, type DiscoveredApp } from '../domain/shadow';
import type { ShadowDecision, Subscription } from '../domain/types';
import { download } from '../lib/download';
import { plural } from '../lib/labels';
import { useStore } from '../state/store';

const LEVEL = { high: 'High risk', medium: 'Medium risk', low: 'Low risk' } as const;
const DECIDED: Record<ShadowDecision, string> = {
  adopt: 'Added to the ledger',
  revoke: 'Revoke requested',
  allow: 'Allowed',
};

function asSubscription(app: DiscoveredApp, today: string, taken: ReadonlySet<string>): Subscription {
  let id = slugify(app.name);
  for (let i = 2; taken.has(id); i++) id = `${slugify(app.name)}-${i}`;
  const touchesPhi =
    app.users.some((u) => PHI_DEPTS.includes(u.dept)) && app.scopes.some((s) => scopeInfo(s).weight >= 3);
  const counts = app.users.reduce<Record<string, number>>(
    (m, u) => ({ ...m, [u.dept]: (m[u.dept] ?? 0) + 1 }),
    {},
  );
  return {
    id,
    name: app.name,
    vendor: app.publisher,
    category: 'Operations',
    plan: 'Unknown',
    pricing: 'flat',
    unitMonthly: 0,
    cycle: 'monthly',
    annualDiscountPct: 0,
    seatsPurchased: app.users.length,
    seatsAssigned: app.users.length,
    seatsActive: app.users.length,
    minSeats: 0,
    renewal: addMonths(today, 1),
    autoRenew: true,
    noticeDays: 0,
    upliftPct: 0,
    owner: 'Marisol Quintero',
    ownerDept: 'it',
    sensitivity: touchesPhi ? 'phi' : 'internal',
    baa: false,
    provides: [id],
    standardFor: [id],
    sharedUsers: 0,
    seatsByDept: Object.keys(counts).length ? counts : splitByHeadcount(app.users.length, ['it']),
    premiumUsed: false,
    signIns: [app.key],
    status: 'active',
    notes: `Found in the consent log: ${plural(app.users.length, 'person')} connected it to Microsoft 365 between ${formatDate(app.firstSeen)} and ${formatDate(app.lastSeen)}. Price and contract still to confirm.`,
  };
}

export default function Unlisted() {
  const { discovery, shadow, setShadow, subs, saveSub, today, byId } = useStore();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { apps } = discovery;
  const selKey = params.get('app') ?? apps[0]?.key ?? '';
  const app = apps.find((a) => a.key === selKey) ?? apps[0];
  const adopted = Object.entries(shadow).filter(([, d]) => d === 'adopt').length;
  const open = apps.filter((a) => !shadow[a.key]).length;
  const decisions = new Map(Object.entries(shadow));

  const adopt = (a: DiscoveredApp) => {
    const s = asSubscription(a, today, new Set(subs.map((x) => x.id)));
    saveSub(s);
    setShadow(a.key, 'adopt');
    navigate(`/ledger/${s.id}`);
  };

  return (
    <div className="page unlisted">
      <header className="ul-head">
        <h1 className="page-title">Apps nobody bought</h1>
        <p className="ul-sum">
          Staff clicked Allow {discovery.total} times in 90 days to connect apps to their work accounts.{' '}
          {discovery.matched} of those were for {plural(discovery.matchedTools.length, 'tool')} already on the
          ledger. These {apps.length} were not
          {adopted > 0 ? `, and ${adopted} ${adopted === 1 ? 'has' : 'have'} since been added` : ''}.
        </p>
        <p className="ul-tools">
          <span>{open} still to review</span>
          <button
            type="button"
            className="link"
            onClick={() => download(`cedarline-unlisted-apps-${today}.csv`, shadowCsv(apps, decisions))}
          >
            Download CSV
          </button>
        </p>
      </header>

      {apps.length === 0 || !app ? (
        <div className="empty on-ink">
          <p>Every app in the consent log is on the ledger.</p>
        </div>
      ) : (
        <div className="ul-grid">
          <ol className="ul-list" aria-label="Unlisted apps, riskiest first">
            {apps.map((a) => {
              const d = shadow[a.key];
              return (
                <li key={a.key}>
                  <button
                    type="button"
                    className={`ul-item${a.key === app.key ? ' sel' : ''}${d ? ' done' : ''}`}
                    aria-current={a.key === app.key ? 'true' : undefined}
                    onClick={() => {
                      setParams({ app: a.key }, { replace: true, preventScrollReset: true });
                      // On one-column layouts the detail sits below the list; bring it into view.
                      if (window.matchMedia('(max-width: 1100px)').matches)
                        requestAnimationFrame(() => document.getElementById('ul-detail')?.scrollIntoView());
                    }}
                  >
                    <span className="ul-name">{a.name}</span>
                    <span className={`ul-level ${a.level}`}>{d ? DECIDED[d] : LEVEL[a.level]}</span>
                    <span className="ul-meta">
                      {plural(a.users.length, 'person', 'people')}, {a.depts.map(deptName).join(', ')}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          <article className="ul-detail paper" id="ul-detail" aria-labelledby="ul-title">
            <header>
              <p className={`ul-badge ${app.level}`}>
                {LEVEL[app.level]}, score {app.score}
              </p>
              <h2 id="ul-title">{app.name}</h2>
              <p className="ul-pub">
                {app.publisher}, {app.verified ? 'verified publisher' : 'publisher not verified'}. First seen{' '}
                {formatDate(app.firstSeen)}, last {ago(app.lastSeen, today)}.
              </p>
            </header>

            <section aria-labelledby="ul-why">
              <h3 id="ul-why">Why it matters</h3>
              <ul className="ul-notes">
                {app.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </section>

            <section aria-labelledby="ul-can">
              <h3 id="ul-can">What people allowed it to do</h3>
              <ul className="ul-scopes">
                {app.scopes.map((s) => (
                  <li key={s} className={scopeInfo(s).weight >= 3 ? 'strong' : undefined}>
                    <span>{scopeInfo(s).plain}</span>
                    <code>{s}</code>
                  </li>
                ))}
              </ul>
            </section>

            <section aria-labelledby="ul-who">
              <h3 id="ul-who">Who connected it</h3>
              <table className="ul-people">
                <thead>
                  <tr>
                    <th scope="col">Person</th>
                    <th scope="col">Department</th>
                    <th scope="col">Allowed</th>
                  </tr>
                </thead>
                <tbody>
                  {app.users.map((u) => (
                    <tr key={u.email}>
                      <td>
                        {u.name}
                        <span className="ul-mail">{u.email}</span>
                      </td>
                      <td>{deptName(u.dept)}</td>
                      <td className="mono">{formatDate(u.at.slice(0, 10), true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section aria-labelledby="ul-do" className="ul-do">
              <h3 id="ul-do">Decide</h3>
              {shadow[app.key] === 'revoke' && (
                <p className="ul-ticket">
                  Ticket text: remove the consent for {app.name} (client id <code>{app.key}</code>) from{' '}
                  {plural(app.users.length, 'account')}, tell those people why, and turn off user consent for
                  unverified publishers.
                </p>
              )}
              {shadow[app.key] === 'adopt' && byId.get(slugify(app.name)) && (
                <p className="ul-ticket">
                  On the ledger as <Link to={`/ledger/${slugify(app.name)}`}>{app.name}</Link>. Confirm its
                  price and contract.
                </p>
              )}
              <div className="ul-actions">
                <button
                  type="button"
                  className="btn-dark"
                  onClick={() => adopt(app)}
                  disabled={!!shadow[app.key]}
                >
                  Add to the ledger
                </button>
                <button
                  type="button"
                  className="btn-line"
                  aria-pressed={shadow[app.key] === 'revoke'}
                  onClick={() => setShadow(app.key, shadow[app.key] === 'revoke' ? null : 'revoke')}
                  disabled={shadow[app.key] === 'adopt'}
                >
                  {shadow[app.key] === 'revoke' ? 'Revoke requested' : 'Ask IT to revoke'}
                </button>
                <button
                  type="button"
                  className="btn-line"
                  aria-pressed={shadow[app.key] === 'allow'}
                  onClick={() => setShadow(app.key, shadow[app.key] === 'allow' ? null : 'allow')}
                  disabled={shadow[app.key] === 'adopt'}
                >
                  {shadow[app.key] === 'allow' ? 'Allowed' : 'Allow it'}
                </button>
              </div>
            </section>
          </article>
        </div>
      )}
    </div>
  );
}
