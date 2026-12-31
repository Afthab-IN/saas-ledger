import { monthLabel } from '../domain/dates';
import { money } from '../domain/money';
import { HEADCOUNT } from '../domain/org';
import { toCsv } from '../domain/csv';
import { applyPlan } from '../domain/savings';
import { forecast, spendByCategory, spendByDept } from '../domain/spend';
import { download } from '../lib/download';
import { useStore } from '../state/store';

const CW = 1200;
const CH = 260;
const TOP = 34;
const BOTTOM = 220;

export default function Spend() {
  const { subs, findings, applied, plan, today } = useStore();
  const after = applyPlan(subs, findings, applied);
  const depts = spendByDept(after);
  const total = plan.after;
  const months = forecast(subs, today);
  const withPlan = forecast(after, today);
  const yearOut = months.reduce((n, m) => n + m.total, 0);
  const yearPlan = withPlan.reduce((n, m) => n + m.total, 0);
  const peak = months.reduce((a, b) => (b.total > a.total ? b : a), months[0]!);
  const max = Math.max(...months.map((m) => m.total), 1);
  const colW = (CW - 40) / months.length;
  const y = (v: number) => BOTTOM - (v / max) * (BOTTOM - TOP);
  const cats = spendByCategory(after);
  const hasPlan = plan.lines.length > 0;

  const csv = () =>
    download(
      `cedarline-spend-by-department-${today}.csv`,
      toCsv(
        ['Department', 'Head count', 'Annual (USD)', 'Per head (USD)'],
        depts.map((d) => [
          d.name,
          d.headcount || '',
          (d.annual / 100).toFixed(2),
          d.headcount ? (d.perHead / 100).toFixed(2) : '',
        ]),
      ),
    );

  return (
    <div className="page spend">
      <header className="sp-head">
        <h1 className="page-title">Spend</h1>
        <p className="sp-big">
          <span className="sp-fig">{money(Math.round(total / HEADCOUNT))}</span>
          <span>
            per employee per year, {money(total)} in all{hasPlan ? ' with your plan' : ''}. Here is who it
            belongs to and when the cash goes out.
          </span>
        </p>
      </header>

      <section className="sp-split" aria-labelledby="split-h">
        <div className="sp-split-head">
          <h2 id="split-h">The bill, split by who holds the seats</h2>
          <button type="button" className="link" onClick={csv}>
            Download CSV
          </button>
        </div>
        <div
          className="split-bar"
          role="img"
          aria-label={depts.map((d) => `${d.name} ${money(d.annual)}`).join(', ')}
        >
          {depts.map((d) => (
            <i
              key={d.id}
              className={d.id === 'unassigned' ? 'waste' : undefined}
              style={{ flexGrow: d.annual, flexBasis: 0 }}
              title={`${d.name}: ${money(d.annual)}`}
            />
          ))}
        </div>
        <table className="sp-table">
          <thead>
            <tr>
              <th scope="col">Department</th>
              <th scope="col" className="num">
                People
              </th>
              <th scope="col" className="num">
                Share
              </th>
              <th scope="col" className="num">
                Per year
              </th>
              <th scope="col" className="num">
                Per head
              </th>
            </tr>
          </thead>
          <tbody>
            {depts.map((d) => (
              <tr key={d.id} className={d.id === 'unassigned' ? 'waste' : undefined}>
                <th scope="row">{d.name}</th>
                <td className="num mono">{d.headcount || ''}</td>
                <td className="num mono">{((d.annual / total) * 100).toFixed(1)}%</td>
                <td className="num mono">{money(d.annual)}</td>
                <td className="num mono">{d.headcount ? money(d.perHead) : 'nobody'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="sp-cash paper" aria-labelledby="cash-h">
        <div className="sp-cash-head">
          <h2 id="cash-h">Cash out, month by month</h2>
          <p>
            {money(yearOut)} over the next 12 months, price rises included.{' '}
            {hasPlan ? (
              <>
                With your plan: <strong className="red">{money(yearPlan)}</strong>.
              </>
            ) : (
              'Take savings on the statement to see the plan drawn in red.'
            )}
          </p>
        </div>
        <div className="sp-chart-scroll">
          <svg
            className="cash"
            viewBox={`0 0 ${CW} ${CH}`}
            role="img"
            aria-label={`Monthly cash out. Biggest month ${monthLabel(peak.month, true)}, ${money(peak.total)}, when ${
              peak.renewals[0]?.name ?? 'several contracts'
            } renews.`}
          >
            <line className="base" x1={20} x2={CW - 20} y1={BOTTOM} y2={BOTTOM} />
            {months.map((m, i) => {
              const x0 = 20 + i * colW + colW * 0.18;
              const w = colW * 0.64;
              const p = withPlan[i]!.total;
              return (
                <g key={m.month}>
                  <rect className="col" x={x0} y={y(m.total)} width={w} height={BOTTOM - y(m.total)} />
                  {hasPlan && p !== m.total && (
                    <line className="plan" x1={x0 - 4} x2={x0 + w + 4} y1={y(p)} y2={y(p)} />
                  )}
                  <text className="mon" x={x0 + w / 2} y={BOTTOM + 20} textAnchor="middle">
                    {monthLabel(m.month)}
                  </text>
                  <text className="val" x={x0 + w / 2} y={y(m.total) - 8} textAnchor="middle">
                    {m.total >= 1_000_00
                      ? `${Math.round(m.total / 100_000)}k`
                      : `${(m.total / 100_000).toFixed(1)}k`}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
        <p className="sp-peak">
          {monthLabel(peak.month, true)} is the heavy month:{' '}
          {peak.renewals
            .slice(0, 3)
            .map((r) => `${r.name} (${money(r.amount)})`)
            .join(', ')}
          {peak.renewals.length > 3 ? ` and ${peak.renewals.length - 3} more` : ''} renew then.
        </p>
      </section>

      <section className="sp-cats" aria-labelledby="cats-h">
        <h2 id="cats-h">By kind of tool</h2>
        <ul>
          {cats.map((c) => (
            <li key={c.category}>
              <span className="sp-cat">{c.category}</span>
              <span className="sp-n">{c.tools} tools</span>
              <span className="mono">{money(c.annual)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
