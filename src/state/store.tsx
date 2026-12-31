import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { DEMO_TODAY } from '../domain/dates';
import { findSavings, planLines, potentialSaving, type Plan } from '../domain/savings';
import { seedConsents, seedSubscriptions } from '../domain/seed';
import { discover, type Discovery } from '../domain/shadow';
import type { Finding, RenewalDecision, ShadowDecision, Subscription } from '../domain/types';
import { db } from './db';

export type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready' };

export interface RenewalNote {
  decision: RenewalDecision;
  at: string;
}

interface Persisted {
  applied: string[];
  renewals: Record<string, RenewalNote>;
  shadow: Record<string, ShadowDecision>;
  welcomeHidden: boolean;
}

const EMPTY: Persisted = { applied: [], renewals: {}, shadow: {}, welcomeHidden: false };
/** Bump when the seed changes so returning visitors get the new data. */
const SEED_VERSION = 'v1';

interface StoreValue {
  load: LoadState;
  today: string;
  subs: Subscription[];
  byId: Map<string, Subscription>;
  findings: Finding[];
  applied: Set<string>;
  plan: Plan;
  potential: number;
  discovery: Discovery;
  renewals: Record<string, RenewalNote>;
  shadow: Record<string, ShadowDecision>;
  welcomeHidden: boolean;
  toggleFinding: (id: string) => void;
  setApplied: (ids: string[]) => void;
  saveSub: (s: Subscription) => void;
  setRenewal: (id: string, d: RenewalDecision | null) => void;
  setShadow: (key: string, d: ShadowDecision | null) => void;
  hideWelcome: (hidden: boolean) => void;
  resetDemo: () => Promise<void>;
}

const StoreContext = createContext<StoreValue | null>(null);

async function loadOrSeed(): Promise<{ subs: Subscription[]; saved: Persisted }> {
  const version = await db.kv.get('seedVersion');
  const count = await db.subs.count();
  if (count === 0 || version?.value !== SEED_VERSION) {
    const subs = seedSubscriptions();
    await db.transaction('rw', db.subs, db.kv, async () => {
      await db.subs.clear();
      await db.kv.clear();
      await db.subs.bulkPut(subs);
      await db.kv.put({ key: 'seedVersion', value: SEED_VERSION });
    });
    return { subs, saved: EMPTY };
  }
  const [rows, kv] = await Promise.all([db.subs.toArray(), db.kv.toArray()]);
  const order = new Map(seedSubscriptions().map((s, i) => [s.id, i]));
  rows.sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999) || a.name.localeCompare(b.name));
  const get = <K extends keyof Persisted>(k: K): Persisted[K] =>
    (kv.find((r) => r.key === k)?.value as Persisted[K] | undefined) ?? EMPTY[k];
  return {
    subs: rows,
    saved: {
      applied: get('applied'),
      renewals: get('renewals'),
      shadow: get('shadow'),
      welcomeHidden: get('welcomeHidden'),
    },
  };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [saved, setSaved] = useState<Persisted>(EMPTY);
  const subsRef = useRef(subs);
  subsRef.current = subs;
  const consents = useMemo(() => seedConsents(), []);

  useEffect(() => {
    let cancelled = false;
    loadOrSeed()
      .then((r) => {
        if (cancelled) return;
        setSubs(r.subs);
        setSaved(r.saved);
        setLoad({ status: 'ready' });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setLoad({
          status: 'error',
          message: e instanceof Error ? e.message : 'The browser would not open its local database.',
        });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const savedRef = useRef(saved);
  savedRef.current = saved;

  // Writes update the ref at once, so two quick clicks in a row both land.
  const persist = useCallback(<K extends keyof Persisted>(key: K, value: Persisted[K]) => {
    const next = { ...savedRef.current, [key]: value };
    savedRef.current = next;
    setSaved(next);
    void db.kv.put({ key, value });
  }, []);

  const findings = useMemo(() => findSavings(subs), [subs]);
  const applied = useMemo(() => {
    const live = new Set(findings.filter((f) => !f.blocked).map((f) => f.id));
    return new Set(saved.applied.filter((id) => live.has(id)));
  }, [saved.applied, findings]);
  const plan = useMemo(() => planLines(subs, findings, applied), [subs, findings, applied]);
  const potential = useMemo(() => potentialSaving(subs, findings), [subs, findings]);
  const discovery = useMemo(() => discover(consents, subs), [consents, subs]);
  const byId = useMemo(() => new Map(subs.map((s) => [s.id, s])), [subs]);

  const toggleFinding = useCallback(
    (id: string) => {
      const next = new Set(savedRef.current.applied);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      persist('applied', [...next]);
    },
    [persist],
  );

  const setApplied = useCallback((ids: string[]) => persist('applied', ids), [persist]);

  const saveSub = useCallback((s: Subscription) => {
    const exists = subsRef.current.some((x) => x.id === s.id);
    const next = exists ? subsRef.current.map((x) => (x.id === s.id ? s : x)) : [...subsRef.current, s];
    subsRef.current = next;
    setSubs(next);
    void db.subs.put(s);
  }, []);

  const setRenewal = useCallback(
    (id: string, d: RenewalDecision | null) => {
      const next = { ...savedRef.current.renewals };
      if (d) next[id] = { decision: d, at: DEMO_TODAY };
      else delete next[id];
      persist('renewals', next);
    },
    [persist],
  );

  const setShadow = useCallback(
    (key: string, d: ShadowDecision | null) => {
      const next = { ...savedRef.current.shadow };
      if (d) next[key] = d;
      else delete next[key];
      persist('shadow', next);
    },
    [persist],
  );

  const hideWelcome = useCallback((hidden: boolean) => persist('welcomeHidden', hidden), [persist]);

  const resetDemo = useCallback(async () => {
    const seed = seedSubscriptions();
    await db.transaction('rw', db.subs, db.kv, async () => {
      await db.subs.clear();
      await db.kv.clear();
      await db.subs.bulkPut(seed);
      await db.kv.put({ key: 'seedVersion', value: SEED_VERSION });
    });
    subsRef.current = seed;
    savedRef.current = EMPTY;
    setSubs(seed);
    setSaved(EMPTY);
  }, []);

  const value = useMemo<StoreValue>(
    () => ({
      load,
      today: DEMO_TODAY,
      subs,
      byId,
      findings,
      applied,
      plan,
      potential,
      discovery,
      renewals: saved.renewals,
      shadow: saved.shadow,
      welcomeHidden: saved.welcomeHidden,
      toggleFinding,
      setApplied,
      saveSub,
      setRenewal,
      setShadow,
      hideWelcome,
      resetDemo,
    }),
    [
      load,
      subs,
      byId,
      findings,
      applied,
      plan,
      potential,
      discovery,
      saved,
      toggleFinding,
      setApplied,
      saveSub,
      setRenewal,
      setShadow,
      hideWelcome,
      resetDemo,
    ],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}
