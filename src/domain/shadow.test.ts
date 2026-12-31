import { describe, expect, it } from 'vitest';
import { seedConsents, seedSubscriptions } from './seed';
import { ago, discover, scoreApp, scopeInfo } from './shadow';
import { sub } from './testkit';
import type { ConsentEvent } from './types';

const ev = (over: Partial<ConsentEvent>): ConsentEvent => ({
  id: 'C-1',
  at: '2026-12-01T10:00:00Z',
  user: 'Pat Doe',
  email: 'pat@cedarlinehealth.example',
  dept: 'it',
  app: 'Thing',
  clientId: 'thing',
  publisher: 'Thing Co',
  verified: true,
  scopes: ['User.Read'],
  ...over,
});

describe('matching against the ledger', () => {
  it('drops apps that are on the ledger by name or sign-in id, ignoring case', () => {
    const subs = [sub({ id: 'a', name: 'Known App', signIns: ['known-client'] })];
    const d = discover(
      [
        ev({ app: 'known app', clientId: 'x1' }),
        ev({ app: 'Renamed', clientId: 'KNOWN-CLIENT' }),
        ev({ app: 'Stranger', clientId: 'stranger' }),
      ],
      subs,
    );
    expect(d.matched).toBe(2);
    expect(d.matchedTools).toEqual(['a']);
    expect(d.apps.map((a) => a.name)).toEqual(['Stranger']);
  });

  it('merges repeat consents by the same person and unions the scopes', () => {
    const d = discover(
      [
        ev({ scopes: ['User.Read'] }),
        ev({ at: '2026-12-05T10:00:00Z', scopes: ['Mail.Read'] }),
        ev({ email: 'sam@cedarlinehealth.example', user: 'Sam Roe', at: '2026-11-20T09:00:00Z' }),
      ],
      [],
    );
    const app = d.apps[0];
    expect(app?.users).toHaveLength(2);
    expect(app?.scopes).toEqual(['Mail.Read', 'User.Read']);
    expect(app?.firstSeen).toBe('2026-11-20');
    expect(app?.lastSeen).toBe('2026-12-05');
  });
});

describe('risk scoring', () => {
  const base = {
    key: 'k',
    name: 'K',
    publisher: 'K Ltd',
    verified: true,
    users: [{ name: 'A', email: 'a@x.example', dept: 'it' as const, at: '2026-12-01' }],
    firstSeen: '2026-12-01',
    lastSeen: '2026-12-01',
    depts: ['it' as const],
  };

  it('treats sign-in only apps as low risk', () => {
    expect(scoreApp({ ...base, scopes: ['openid', 'profile'] })).toMatchObject({ score: 0, level: 'low' });
  });

  it('raises the score when mail or files from patient-facing teams are in reach', () => {
    const it = scoreApp({ ...base, scopes: ['Mail.Read'] });
    const clinical = scoreApp({
      ...base,
      scopes: ['Mail.Read'],
      users: [{ ...base.users[0]!, dept: 'clinical' }],
    });
    expect(clinical.score - it.score).toBe(3);
    expect(clinical.notes.join(' ')).toContain('no Business Associate Agreement');
  });

  it('adds weight for unverified publishers and offline access', () => {
    const r = scoreApp({ ...base, verified: false, scopes: ['Files.ReadWrite.All', 'offline_access'] });
    expect(r.score).toBe(10 + 2 + 1);
    expect(r.level).toBe('high');
    expect(r.notes).toContain('The publisher, K Ltd, is not verified.');
  });

  it('describes unknown scopes instead of hiding them', () => {
    expect(scopeInfo('Sites.FullControl.All')).toEqual({ weight: 2, plain: 'Sites.FullControl.All' });
  });
});

describe('the seeded consent log', () => {
  const events = seedConsents();
  const d = discover(events, seedSubscriptions());

  it('is the same on every load', () => {
    expect(seedConsents()).toEqual(events);
  });

  it('finds twelve apps nobody put on the ledger', () => {
    expect(d.apps).toHaveLength(12);
    expect(d.matchedTools).toContain('chartwell');
    expect(d.apps.filter((a) => a.level === 'high').map((a) => a.name)).toEqual([
      'PDFNimbus',
      'TranscribeMate',
      'DocuLens OCR',
      'Sortwise Mail',
      'MailMerge Express',
      'Gridnote',
    ]);
  });

  it('uses only .example addresses', () => {
    expect(events.every((e) => e.email.endsWith('@cedarlinehealth.example'))).toBe(true);
  });
});

describe('ago', () => {
  it('reads naturally', () => {
    expect(ago('2026-12-31', '2026-12-31')).toBe('today');
    expect(ago('2026-12-30', '2026-12-31')).toBe('yesterday');
    expect(ago('2026-12-21', '2026-12-31')).toBe('10 days ago');
  });
});
