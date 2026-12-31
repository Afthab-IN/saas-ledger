/** Browser storage: the ledger and every decision live in IndexedDB, so edits survive a reload. */
import Dexie, { type Table } from 'dexie';
import type { Subscription } from '../domain/types';

export interface KvRecord {
  key: string;
  value: unknown;
}

class LedgerDb extends Dexie {
  subs!: Table<Subscription, string>;
  kv!: Table<KvRecord, string>;

  constructor() {
    super('saas-ledger');
    this.version(1).stores({ subs: 'id', kv: 'key' });
  }
}

export const db = new LedgerDb();
