/** Core records. Money is always integer cents so totals never drift. */

export type DeptId = 'clinical' | 'frontdesk' | 'billing' | 'care' | 'hr' | 'finance' | 'it' | 'leadership';

export type Category =
  'Clinical' | 'Patient contact' | 'Collaboration' | 'Security and IT' | 'Finance and HR' | 'Operations';

export type Cycle = 'monthly' | 'annual';

/** What the tool holds. `phi` means protected health information under HIPAA. */
export type Sensitivity = 'phi' | 'confidential' | 'internal' | 'public';

export interface Subscription {
  id: string;
  name: string;
  vendor: string;
  category: Category;
  plan: string;
  /** `seat`: priced per seat. `flat`: one price whatever the head count. */
  pricing: 'seat' | 'flat';
  /** Cents per seat per month (seat pricing) or per month (flat), at the current billing cycle. */
  unitMonthly: number;
  cycle: Cycle;
  /** Percent off if a monthly plan moves to annual billing. 0 when there is no offer. */
  annualDiscountPct: number;
  seatsPurchased: number;
  seatsAssigned: number;
  /** Seats with a sign-in in the last 30 days. */
  seatsActive: number;
  /** Contract floor: seats can not go below this before the term ends. */
  minSeats: number;
  /** Next renewal or billing date, YYYY-MM-DD. */
  renewal: string;
  autoRenew: boolean;
  /** Days of written notice the contract needs to cancel or change. */
  noticeDays: number;
  /** Expected price rise at renewal, percent. */
  upliftPct: number;
  owner: string;
  ownerDept: DeptId;
  sensitivity: Sensitivity;
  /** A Business Associate Agreement is signed with the vendor. */
  baa: boolean;
  /** Capabilities the tool provides, for duplicate detection. */
  provides: string[];
  /** Capabilities Cedarline has picked this tool as the standard for. */
  standardFor: string[];
  /** Active users of this tool who already hold a seat on the standard tool. */
  sharedUsers: number;
  /** Assigned seats per department. */
  seatsByDept: Partial<Record<DeptId, number>>;
  /** A cheaper tier, offered when nobody uses the premium features. */
  downgrade?: { plan: string; unitMonthly: number; premium: string };
  premiumUsed: boolean;
  /** Sign-in names and OAuth client ids this tool appears under in consent logs. */
  signIns: string[];
  status: 'active' | 'cancelled';
  notes: string;
}

export type FindingKind = 'retire' | 'unused' | 'idle' | 'downgrade' | 'annual';

export interface Finding {
  id: string;
  kind: FindingKind;
  subId: string;
  /** For `retire`, the tool that takes over. */
  survivorId?: string;
  /** Seats removed (`unused`, `idle`) or extra seats the survivor needs (`retire`). */
  seats: number;
  confidence: 'high' | 'medium';
  /** Plain-English reason, one or two sentences. */
  why: string;
  /** What to do. */
  action: string;
  /** Set when the saving exists but can not be taken yet, with the reason. */
  blocked?: string;
}

export interface ConsentEvent {
  id: string;
  at: string;
  user: string;
  email: string;
  dept: DeptId;
  app: string;
  clientId: string;
  publisher: string;
  verified: boolean;
  scopes: string[];
}

export type RenewalDecision = 'renew' | 'renegotiate' | 'cancel';
export type ShadowDecision = 'adopt' | 'revoke' | 'allow';
