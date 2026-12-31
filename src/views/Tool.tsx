import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { formatDate } from '../domain/dates';
import { draftFrom, parseDraft, type Draft, type Errors } from '../domain/edit';
import { annualCost, money, receiptAmount } from '../domain/money';
import { DEPARTMENTS, deptName } from '../domain/org';
import { renewalSentence, renewalView } from '../domain/renewals';
import { applyPlan } from '../domain/savings';
import type { Subscription } from '../domain/types';
import { Offers } from '../components/Offers';
import { CATEGORY_ORDER } from '../components/Receipt';
import { SeatStrip } from '../components/SeatStrip';
import { DATA_LABEL, missingBaa } from '../lib/labels';
import { useStore } from '../state/store';

function Field({
  label,
  error,
  children,
  hint,
  wide,
}: {
  label: string;
  error?: string;
  hint?: string;
  wide?: boolean;
  children: (props: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode;
}) {
  const id = `f-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  const described =
    [hint ? `${id}-hint` : '', error ? `${id}-err` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`field${wide ? ' wide' : ''}${error ? ' bad' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': described })}
      {hint && (
        <span className="hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      {error && (
        <span className="err" id={`${id}-err`}>
          {error}
        </span>
      )}
    </div>
  );
}

function Slip({ s }: { s: Subscription }) {
  const { subs, findings, applied, today } = useStore();
  const after = applyPlan(subs, findings, applied).find((x) => x.id === s.id);
  const afterCost = after ? annualCost(after) : 0;
  const cost = annualCost(s);
  const v = renewalView(s, today);
  const rows: [string, string, string?][] = [
    ['Plan', s.plan],
    [
      'Pricing',
      s.pricing === 'seat'
        ? `${s.seatsPurchased} x ${receiptAmount(s.unitMonthly)} x 12`
        : `${receiptAmount(s.unitMonthly)} x 12`,
    ],
    ['Billing', s.cycle === 'annual' ? 'Annual' : 'Monthly'],
    ['Per year', receiptAmount(cost)],
  ];
  if (afterCost !== cost) rows.push(['With plan', receiptAmount(afterCost), 'red']);
  rows.push(
    ['Renews', formatDate(v.renewal)],
    ['Notice', `${s.noticeDays} days, by ${formatDate(v.noticeBy, true)}`, v.locked ? 'red' : undefined],
    ['Price rise', `${s.upliftPct}%, then ${receiptAmount(v.projected)}`],
    ['Owner', s.owner],
    [
      'Data',
      `${DATA_LABEL[s.sensitivity]}${s.sensitivity === 'phi' ? (s.baa ? ', BAA' : ', NO BAA') : ''}`,
      missingBaa(s) ? 'red' : undefined,
    ],
  );
  return (
    <div className="slip">
      <div className="rc-slot" aria-hidden="true" />
      <div className="rc-paper slip-paper">
        <p className="rc-org">{s.name}</p>
        <p className="slip-vendor">{s.vendor}</p>
        <dl className="slip-rows">
          {rows.map(([k, val, tone]) => (
            <div key={k} className={tone}>
              <dt>{k}</dt>
              <dd>{val}</dd>
            </div>
          ))}
        </dl>
        {s.status === 'cancelled' && <p className="slip-void">Cancelled</p>}
      </div>
    </div>
  );
}

export default function Tool() {
  const { id } = useParams();
  const isNew = !id;
  const { byId, findings, saveSub, subs, today } = useStore();
  const sub = id ? byId.get(id) : undefined;
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft>(() => draftFrom(sub));
  const [errors, setErrors] = useState<Errors>({});
  const [saved, setSaved] = useState('');

  useEffect(() => {
    setDraft(draftFrom(sub));
    setErrors({});
    // Only reset when moving to another record, not on every save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (!saved) return;
    const t = window.setTimeout(() => setSaved(''), 3000);
    return () => window.clearTimeout(t);
  }, [saved]);

  if (id && !sub) {
    return (
      <section className="page narrow lost">
        <p className="lost-code" aria-hidden="true">
          VOID
        </p>
        <h1 className="page-title">No tool called {id}</h1>
        <p>
          It may have been added in another browser. <Link to="/ledger">Back to the ledger</Link>
        </p>
      </section>
    );
  }

  const up = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = parseDraft(draft, sub, new Set(subs.map((s) => s.id)));
    if (!r.ok) {
      setErrors(r.errors);
      setSaved('');
      return;
    }
    setErrors({});
    saveSub(r.sub);
    if (isNew) navigate(`/ledger/${r.sub.id}`);
    else setSaved('Saved. The statement and savings have been worked out again.');
  };
  const errorCount = Object.keys(errors).length;
  const mine = sub ? findings.filter((f) => f.subId === sub.id) : [];
  const v = sub ? renewalView(sub, today) : undefined;

  return (
    <div className="page tool">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/ledger">Ledger</Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{sub ? sub.name : 'New subscription'}</span>
      </nav>
      <header className="tool-head">
        <h1 className="page-title">{sub ? sub.name : 'Add a subscription'}</h1>
        {sub && v && (
          <p className="tool-lede">
            {money(annualCost(sub))} a year, owned by {sub.owner} in {deptName(sub.ownerDept)}.{' '}
            {sub.cycle === 'annual' ? renewalSentence(v) : 'Billed monthly, so it can stop at any bill.'}
          </p>
        )}
        {sub && missingBaa(sub) && (
          <p className="callout">
            This tool holds patient data and there is no Business Associate Agreement with {sub.vendor}. HIPAA
            requires one (45 CFR 164.308(b)). Sign one or move the data.
          </p>
        )}
      </header>
      <div className="tool-grid">
        <div className="tool-main">
          {sub && (
            <section className="tool-sec first" aria-labelledby="sav-h">
              <h2 id="sav-h">Savings</h2>
              <Offers findings={mine} />
            </section>
          )}

          <section className={`tool-sec${sub ? '' : ' first'}`} aria-labelledby="edit-h">
            <h2 id="edit-h">{sub ? 'Edit the record' : 'The record'}</h2>
            <form className="form" onSubmit={submit} noValidate>
              {errorCount > 0 && (
                <p className="form-alert" role="alert">
                  {errorCount === 1 ? 'One field needs' : `${errorCount} fields need`} attention.
                </p>
              )}
              {isNew && (
                <>
                  <Field label="Tool name" error={errors.name}>
                    {(p) => <input {...p} value={draft.name} onChange={(e) => up('name', e.target.value)} />}
                  </Field>
                  <Field label="Vendor" error={errors.vendor}>
                    {(p) => (
                      <input {...p} value={draft.vendor} onChange={(e) => up('vendor', e.target.value)} />
                    )}
                  </Field>
                  <Field label="Category">
                    {(p) => (
                      <select
                        {...p}
                        value={draft.category}
                        onChange={(e) => up('category', e.target.value as Draft['category'])}
                      >
                        {CATEGORY_ORDER.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <Field label="Pricing">
                    {(p) => (
                      <select
                        {...p}
                        value={draft.pricing}
                        onChange={(e) => up('pricing', e.target.value as Draft['pricing'])}
                      >
                        <option value="seat">Per seat</option>
                        <option value="flat">Flat price</option>
                      </select>
                    )}
                  </Field>
                </>
              )}
              <Field label="Plan">
                {(p) => <input {...p} value={draft.plan} onChange={(e) => up('plan', e.target.value)} />}
              </Field>
              <Field
                label={draft.pricing === 'seat' ? 'Price per seat per month ($)' : 'Price per month ($)'}
                error={errors.price}
              >
                {(p) => (
                  <input
                    {...p}
                    inputMode="decimal"
                    value={draft.price}
                    onChange={(e) => up('price', e.target.value)}
                  />
                )}
              </Field>
              <Field label="Billing">
                {(p) => (
                  <select
                    {...p}
                    value={draft.cycle}
                    onChange={(e) => up('cycle', e.target.value as Draft['cycle'])}
                  >
                    <option value="annual">Annual</option>
                    <option value="monthly">Monthly</option>
                  </select>
                )}
              </Field>
              {draft.cycle === 'monthly' && (
                <Field
                  label="Annual billing discount (%)"
                  error={errors.discount}
                  hint="0 if the vendor offers none."
                >
                  {(p) => (
                    <input
                      {...p}
                      inputMode="numeric"
                      value={draft.discount}
                      onChange={(e) => up('discount', e.target.value)}
                    />
                  )}
                </Field>
              )}
              <Field label="Seats paid for" error={errors.purchased}>
                {(p) => (
                  <input
                    {...p}
                    inputMode="numeric"
                    value={draft.purchased}
                    onChange={(e) => up('purchased', e.target.value)}
                  />
                )}
              </Field>
              <Field label="Seats assigned" error={errors.assigned}>
                {(p) => (
                  <input
                    {...p}
                    inputMode="numeric"
                    value={draft.assigned}
                    onChange={(e) => up('assigned', e.target.value)}
                  />
                )}
              </Field>
              <Field label="Active in last 30 days" error={errors.active}>
                {(p) => (
                  <input
                    {...p}
                    inputMode="numeric"
                    value={draft.active}
                    onChange={(e) => up('active', e.target.value)}
                  />
                )}
              </Field>
              <Field label="Contract seat floor" error={errors.minSeats}>
                {(p) => (
                  <input
                    {...p}
                    inputMode="numeric"
                    value={draft.minSeats}
                    onChange={(e) => up('minSeats', e.target.value)}
                  />
                )}
              </Field>
              <Field label="Next renewal" error={errors.renewal}>
                {(p) => (
                  <input
                    {...p}
                    type="date"
                    value={draft.renewal}
                    onChange={(e) => up('renewal', e.target.value)}
                  />
                )}
              </Field>
              <Field label="Notice needed (days)" error={errors.notice}>
                {(p) => (
                  <input
                    {...p}
                    inputMode="numeric"
                    value={draft.notice}
                    onChange={(e) => up('notice', e.target.value)}
                  />
                )}
              </Field>
              <Field label="Expected price rise (%)" error={errors.uplift}>
                {(p) => (
                  <input
                    {...p}
                    inputMode="decimal"
                    value={draft.uplift}
                    onChange={(e) => up('uplift', e.target.value)}
                  />
                )}
              </Field>
              <Field label="Owner" error={errors.owner}>
                {(p) => <input {...p} value={draft.owner} onChange={(e) => up('owner', e.target.value)} />}
              </Field>
              <Field label="Owning department">
                {(p) => (
                  <select
                    {...p}
                    value={draft.ownerDept}
                    onChange={(e) => up('ownerDept', e.target.value as Draft['ownerDept'])}
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Data it holds">
                {(p) => (
                  <select
                    {...p}
                    value={draft.sensitivity}
                    onChange={(e) => up('sensitivity', e.target.value as Draft['sensitivity'])}
                  >
                    {(Object.keys(DATA_LABEL) as Draft['sensitivity'][]).map((k) => (
                      <option key={k} value={k}>
                        {DATA_LABEL[k]}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <div className="checks wide">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={draft.autoRenew}
                    onChange={(e) => up('autoRenew', e.target.checked)}
                  />
                  Renews automatically
                </label>
                <label className="check">
                  <input type="checkbox" checked={draft.baa} onChange={(e) => up('baa', e.target.checked)} />
                  Business Associate Agreement signed
                </label>
                {sub?.downgrade && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={draft.premiumUsed}
                      onChange={(e) => up('premiumUsed', e.target.checked)}
                    />
                    Someone uses {sub.downgrade.premium}
                  </label>
                )}
              </div>
              <Field label="Notes" wide>
                {(p) => (
                  <textarea
                    {...p}
                    rows={3}
                    value={draft.notes}
                    onChange={(e) => up('notes', e.target.value)}
                  />
                )}
              </Field>
              <div className="form-actions wide">
                <button type="submit" className="btn">
                  {isNew ? 'Add to the ledger' : 'Save changes'}
                </button>
                {sub && (
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => {
                      saveSub({ ...sub, status: sub.status === 'active' ? 'cancelled' : 'active' });
                      setSaved(sub.status === 'active' ? 'Marked as cancelled.' : 'Back on the books.');
                    }}
                  >
                    {sub.status === 'active' ? 'Mark as cancelled' : 'Reactivate'}
                  </button>
                )}
                <span className="saved" role="status" aria-live="polite">
                  {saved}
                </span>
              </div>
            </form>
          </section>
        </div>
        <aside className="tool-side" aria-label="Record">
          {sub ? (
            <>
              <Slip s={sub} />
              {sub.pricing === 'seat' && (
                <div className="tool-seats">
                  <SeatStrip sub={sub} />
                </div>
              )}
              {sub.notes && <p className="tool-notes">{sub.notes}</p>}
            </>
          ) : (
            <p className="tool-notes">
              Fill in what the contract says. The savings finder, renewal calendar and spend split pick the
              new tool up as soon as it is added.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
