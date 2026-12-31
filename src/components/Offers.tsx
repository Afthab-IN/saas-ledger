import { money } from '../domain/money';
import { findingTitle, marginalSaving } from '../domain/savings';
import type { Finding } from '../domain/types';
import { useStore } from '../state/store';

/** The savings found on one tool, each a toggle that adds it to or takes it off the plan. */
export function Offers({ findings, tone = 'ink' }: { findings: Finding[]; tone?: 'ink' | 'paper' }) {
  const { subs, findings: all, applied, plan, toggleFinding } = useStore();
  const inPlan = new Map(plan.lines.map((l) => [l.finding.id, l.saving]));
  if (findings.length === 0)
    return <p className="offers-none">Nothing to take back on this one. It is used and sized right.</p>;
  return (
    <ul className={`offers ${tone}`}>
      {findings.map((f) => {
        const on = applied.has(f.id);
        const value = f.blocked ? 0 : (inPlan.get(f.id) ?? marginalSaving(subs, all, applied, f.id));
        return (
          <li key={f.id} className={f.blocked ? 'blocked' : on ? 'on' : ''}>
            <div className="offer-head">
              <strong>{findingTitle(f, subs)}</strong>
              <span className="offer-amt">{f.blocked ? 'blocked' : `${money(value)} a year`}</span>
            </div>
            <p>{f.why}</p>
            {f.blocked ? (
              <p className="offer-block">{f.blocked}</p>
            ) : (
              <div className="offer-foot">
                <span className="offer-action">{f.action}</span>
                <button
                  type="button"
                  className={on ? 'btn-line on' : 'btn-line'}
                  aria-pressed={on}
                  onClick={() => toggleFinding(f.id)}
                >
                  {on ? 'In the plan' : 'Add to plan'}
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
