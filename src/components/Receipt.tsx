import { formatDate } from '../domain/dates';
import { annualCost, receiptAmount } from '../domain/money';
import { HEADCOUNT } from '../domain/org';
import { hashString } from '../domain/prng';
import { findingTitle, marginalSaving } from '../domain/savings';
import type { Category, Finding, Subscription } from '../domain/types';
import { useStore } from '../state/store';
import { Ticker } from './Ticker';

export const CATEGORY_ORDER: readonly Category[] = [
  'Clinical',
  'Patient contact',
  'Collaboration',
  'Security and IT',
  'Finance and HR',
  'Operations',
];

const amt = (n: number) => receiptAmount(n);

/** Bars for the foot of the receipt, derived from the total so they change when the plan does. */
function Barcode({ seed }: { seed: number }) {
  const bars: number[] = [];
  let h = hashString(String(seed));
  for (let i = 0; i < 46; i++) {
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    bars.push(1 + (h % 3));
  }
  return (
    <div className="rc-barcode" aria-hidden="true">
      {bars.map((w, i) => (
        <i key={i} style={{ width: `${w}px`, opacity: i % 2 ? 0 : 1 }} />
      ))}
    </div>
  );
}

interface Props {
  selected?: string;
  onSelect: (id: string) => void;
  showOffers: boolean;
}

export function Receipt({ selected, onSelect, showOffers }: Props) {
  const { subs, findings, applied, plan, today, toggleFinding } = useStore();
  const lineFor = new Map(plan.lines.map((l) => [l.finding.id, l.saving]));
  const byTool = new Map<string, Finding[]>();
  for (const f of findings) byTool.set(f.subId, [...(byTool.get(f.subId) ?? []), f]);
  const retired = new Set(plan.lines.filter((l) => l.finding.kind === 'retire').map((l) => l.finding.subId));
  const taken = plan.before - plan.after;
  const groups = CATEGORY_ORDER.map((c) => ({ c, items: subs.filter((s) => s.category === c) })).filter(
    (g) => g.items.length > 0,
  );
  const active = subs.filter((s) => s.status === 'active').length;

  const offerLine = (f: Finding, s: Subscription) => {
    const on = applied.has(f.id);
    const value = f.blocked ? 0 : (lineFor.get(f.id) ?? marginalSaving(subs, findings, applied, f.id));
    if (!showOffers && !on) return null;
    const title = findingTitle(f, subs);
    if (f.blocked)
      return (
        <li key={f.id}>
          <button type="button" className="rc-offer blocked" onClick={() => onSelect(s.id)}>
            <span className="rc-box" aria-hidden="true" />
            <span className="rc-name">{title}</span>
            <span className="rc-amt">needs BAA</span>
          </button>
        </li>
      );
    return (
      <li key={f.id}>
        <button
          type="button"
          className={`rc-offer${on ? ' on' : ''}`}
          aria-pressed={on}
          aria-label={`${s.name}: ${title}, saves ${amt(value)} a year`}
          onClick={() => {
            toggleFinding(f.id);
            onSelect(s.id);
          }}
        >
          <span className="rc-box" aria-hidden="true" />
          <span className="rc-name">{title}</span>
          <span className="rc-amt">{on ? amt(-value) : amt(value)}</span>
        </button>
      </li>
    );
  };

  return (
    <div className="rc">
      <div className="rc-slot" aria-hidden="true" />
      <article className="rc-paper" aria-label="Annual software statement">
        <header className="rc-head">
          <p className="rc-org">Cedarline Health</p>
          <p>Software and licences, per year</p>
          <p className="rc-meta">
            <span>{formatDate(today)}</span>
            <span>{active} tools</span>
          </p>
        </header>
        <div className="rc-cols" aria-hidden="true">
          <span>Qty</span>
          <span>Item</span>
          <span>Amount</span>
        </div>
        {groups.map((g) => (
          <section key={g.c} className="rc-group" aria-label={g.c}>
            <h3 className="rc-cat">{g.c}</h3>
            <ul>
              {g.items.map((s) => {
                const gone = retired.has(s.id) || s.status === 'cancelled';
                const offers = byTool.get(s.id) ?? [];
                return (
                  <li key={s.id} className={selected === s.id ? 'sel' : undefined}>
                    <button
                      type="button"
                      className={`rc-item${gone ? ' gone' : ''}`}
                      aria-current={selected === s.id ? 'true' : undefined}
                      aria-label={`${s.name}, ${s.pricing === 'seat' ? `${s.seatsPurchased} seats` : 'flat price'}, ${amt(annualCost(s))} a year`}
                      onClick={() => onSelect(s.id)}
                    >
                      <span className="rc-qty">{s.pricing === 'seat' ? s.seatsPurchased : 1}</span>
                      <span className="rc-name">{s.name}</span>
                      <span className="rc-amt">{amt(annualCost(s))}</span>
                    </button>
                    {offers.length > 0 && <ul className="rc-offers">{offers.map((f) => offerLine(f, s))}</ul>}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <dl className="rc-foot">
          <div>
            <dt>Subtotal</dt>
            <dd>{amt(plan.before)}</dd>
          </div>
          <div className={taken > 0 ? 'red' : 'quiet'}>
            <dt>Savings taken ({plan.lines.length})</dt>
            <dd>
              <Ticker value={-taken} format={amt} />
            </dd>
          </div>
          <div className="rc-total">
            <dt>Total per year</dt>
            <dd>
              <Ticker value={plan.after} format={amt} />
            </dd>
          </div>
          <div>
            <dt>Per month</dt>
            <dd>{amt(Math.round(plan.after / 12))}</dd>
          </div>
          <div>
            <dt>Per employee ({HEADCOUNT})</dt>
            <dd>{amt(Math.round(plan.after / HEADCOUNT))}</dd>
          </div>
        </dl>
        <Barcode seed={plan.after} />
        <p className="rc-thanks">Prices exclude tax. All figures fictional.</p>
      </article>
    </div>
  );
}
