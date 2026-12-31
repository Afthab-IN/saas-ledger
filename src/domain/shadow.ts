/**
 * Shadow IT discovery. Reads OAuth consent events (a person clicking "Allow" for a third-party app on
 * their work account), drops the apps that are already on the ledger, and scores the rest by what
 * they can reach.
 */
import { daysBetween } from './dates';
import { deptName } from './org';
import type { ConsentEvent, DeptId, Subscription } from './types';

export interface ScopeInfo {
  /** 0 (sign-in only) to 5 (read and write every file). */
  weight: number;
  plain: string;
}

export const SCOPES: Record<string, ScopeInfo> = {
  openid: { weight: 0, plain: 'Sign in' },
  profile: { weight: 0, plain: 'See your name and photo' },
  email: { weight: 0, plain: 'See your email address' },
  'User.Read': { weight: 0, plain: 'Read your profile' },
  offline_access: { weight: 1, plain: 'Keep access when you are not signed in' },
  'Calendars.Read': { weight: 1, plain: 'Read your calendar' },
  'Calendars.ReadWrite': { weight: 2, plain: 'Read and change your calendar' },
  'Contacts.Read': { weight: 2, plain: 'Read your contacts' },
  'OnlineMeetings.Read': { weight: 3, plain: 'Read your meetings and recordings' },
  'Chat.Read': { weight: 3, plain: 'Read your chats' },
  'Mail.Send': { weight: 3, plain: 'Send email as you' },
  'Mail.Read': { weight: 4, plain: 'Read all your email' },
  'Mail.ReadWrite': { weight: 4, plain: 'Read, change and delete your email' },
  'Files.Read.All': { weight: 4, plain: 'Read every file you can open' },
  'Files.ReadWrite.All': { weight: 5, plain: 'Read, change and delete every file you can open' },
  'Directory.Read.All': { weight: 4, plain: 'Read the whole staff directory' },
};

export const scopeInfo = (scope: string): ScopeInfo => SCOPES[scope] ?? { weight: 2, plain: scope };

/** Departments whose mail and files routinely carry patient details. */
export const PHI_DEPTS: readonly DeptId[] = ['clinical', 'frontdesk', 'billing', 'care'];

export type RiskLevel = 'high' | 'medium' | 'low';

export interface AppUser {
  name: string;
  email: string;
  dept: DeptId;
  at: string;
}

export interface DiscoveredApp {
  key: string;
  name: string;
  publisher: string;
  verified: boolean;
  scopes: string[];
  users: AppUser[];
  firstSeen: string;
  lastSeen: string;
  depts: DeptId[];
  score: number;
  level: RiskLevel;
  notes: string[];
}

export interface Discovery {
  apps: DiscoveredApp[];
  /** Consent events that matched a tool on the ledger. */
  matched: number;
  /** Ledger tools seen in the log, by id. */
  matchedTools: string[];
  total: number;
}

const norm = (s: string) => s.trim().toLowerCase();

export function ledgerIndex(subs: readonly Subscription[]): Map<string, string> {
  const idx = new Map<string, string>();
  for (const s of subs) {
    idx.set(norm(s.name), s.id);
    for (const n of s.signIns) idx.set(norm(n), s.id);
  }
  return idx;
}

export function scoreApp(app: Omit<DiscoveredApp, 'score' | 'level' | 'notes'>): {
  score: number;
  level: RiskLevel;
  notes: string[];
} {
  const notes: string[] = [];
  const top = app.scopes.reduce((m, s) => Math.max(m, scopeInfo(s).weight), 0);
  let score = top * 2;
  const worst = app.scopes.filter((s) => scopeInfo(s).weight === top && top > 0);
  const n = app.users.length;
  const people = `${n} ${n === 1 ? 'person' : 'people'}`;
  if (top >= 3)
    notes.push(`Can ${worst.map((s) => scopeInfo(s).plain.toLowerCase()).join(' and ')}, for ${people}.`);
  else if (top > 0)
    notes.push(`Limited reach: ${worst.map((s) => scopeInfo(s).plain.toLowerCase()).join(', ')}.`);
  else notes.push(`Sign-in only. It sees names and email addresses, nothing else.`);

  if (n >= 10) score += 2;
  else if (n >= 4) score += 1;

  const phiUsers = app.users.filter((u) => PHI_DEPTS.includes(u.dept));
  if (top >= 3 && phiUsers.length > 0) {
    score += 3;
    const depts = [...new Set(phiUsers.map((u) => deptName(u.dept)))].join(', ');
    notes.push(
      `${phiUsers.length} of them work in ${depts}, where mail and files often hold patient details. There is no Business Associate Agreement.`,
    );
  }
  if (!app.verified) {
    score += 2;
    notes.push(`The publisher, ${app.publisher}, is not verified.`);
  }
  if (app.scopes.includes('offline_access') && top >= 2) {
    score += 1;
    notes.push(`It keeps access after people sign out.`);
  }
  const level: RiskLevel = score >= 9 ? 'high' : score >= 5 ? 'medium' : 'low';
  return { score, level, notes };
}

export function discover(events: readonly ConsentEvent[], subs: readonly Subscription[]): Discovery {
  const idx = ledgerIndex(subs);
  const groups = new Map<string, ConsentEvent[]>();
  const matchedTools = new Set<string>();
  let matched = 0;
  for (const e of events) {
    const tool = idx.get(norm(e.clientId)) ?? idx.get(norm(e.app));
    if (tool) {
      matched += 1;
      matchedTools.add(tool);
      continue;
    }
    const list = groups.get(e.clientId) ?? [];
    list.push(e);
    groups.set(e.clientId, list);
  }
  const apps = [...groups.entries()].map(([key, list]) => {
    const sorted = [...list].sort((a, b) => a.at.localeCompare(b.at));
    const first = sorted[0] as ConsentEvent;
    const byUser = new Map<string, AppUser>();
    for (const e of sorted) byUser.set(e.email, { name: e.user, email: e.email, dept: e.dept, at: e.at });
    const scopes = [...new Set(sorted.flatMap((e) => e.scopes))].sort(
      (a, b) => scopeInfo(b).weight - scopeInfo(a).weight || a.localeCompare(b),
    );
    const base = {
      key,
      name: first.app,
      publisher: first.publisher,
      verified: sorted.every((e) => e.verified),
      scopes,
      users: [...byUser.values()].sort((a, b) => a.name.localeCompare(b.name)),
      firstSeen: first.at.slice(0, 10),
      lastSeen: (sorted[sorted.length - 1] as ConsentEvent).at.slice(0, 10),
      depts: [...new Set(sorted.map((e) => e.dept))],
    };
    return { ...base, ...scoreApp(base) };
  });
  apps.sort((a, b) => b.score - a.score || b.users.length - a.users.length || a.name.localeCompare(b.name));
  return { apps, matched, matchedTools: [...matchedTools].sort(), total: events.length };
}

/** "3 days ago", "today". */
export function ago(date: string, today: string): string {
  const d = daysBetween(date, today);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  return `${d} days ago`;
}
