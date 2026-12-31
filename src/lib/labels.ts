import type { Sensitivity, Subscription } from '../domain/types';

export const DATA_LABEL: Record<Sensitivity, string> = {
  phi: 'Patient data',
  confidential: 'Confidential',
  internal: 'Internal',
  public: 'Public',
};

/** A HIPAA problem worth flagging wherever the tool appears. */
export const missingBaa = (s: Subscription) => s.sensitivity === 'phi' && !s.baa && s.status === 'active';

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
