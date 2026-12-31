/** Small builders for unit tests. */
import type { Subscription } from './types';

export function sub(over: Partial<Subscription> & { id: string }): Subscription {
  return {
    name: over.id,
    vendor: `${over.id} Inc.`,
    category: 'Operations',
    plan: 'Standard',
    pricing: 'seat',
    unitMonthly: 1000,
    cycle: 'annual',
    annualDiscountPct: 0,
    seatsPurchased: 10,
    seatsAssigned: 10,
    seatsActive: 10,
    minSeats: 0,
    renewal: '2027-06-30',
    autoRenew: true,
    noticeDays: 30,
    upliftPct: 0,
    owner: 'Test Owner',
    ownerDept: 'it',
    sensitivity: 'internal',
    baa: false,
    provides: [],
    standardFor: [],
    sharedUsers: 0,
    seatsByDept: { it: over.seatsAssigned ?? 10 },
    premiumUsed: false,
    signIns: [],
    status: 'active',
    notes: '',
    ...over,
  };
}
