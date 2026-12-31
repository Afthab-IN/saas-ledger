import type { Subscription } from '../domain/types';

/**
 * One mark per seat: solid for people who used it this month, hollow for assigned but idle, a dot for
 * seats nobody holds. Over 240 seats each mark stands for several, and the legend says so.
 */
export function SeatStrip({ sub, compact = false }: { sub: Subscription; compact?: boolean }) {
  const { seatsPurchased: p, seatsAssigned: a, seatsActive: act } = sub;
  const per = p > 240 ? Math.ceil(p / 240) : 1;
  const marks = Math.ceil(p / per);
  const activeMarks = Math.round(act / per);
  const assignedMarks = Math.round(a / per);
  const idle = Math.max(0, a - act);
  const unassigned = Math.max(0, p - a);
  return (
    <figure className={`seats${compact ? ' compact' : ''}`}>
      <div
        className="seat-marks"
        role="img"
        aria-label={`${p} seats paid for: ${act} used in the last 30 days, ${idle} assigned but idle, ${unassigned} not assigned`}
      >
        {Array.from({ length: marks }, (_, i) => (
          <i key={i} className={i < activeMarks ? 'on' : i < assignedMarks ? 'idle' : 'free'} />
        ))}
      </div>
      <figcaption>
        <span>
          <i className="on" aria-hidden="true" /> {act} active
        </span>
        <span>
          <i className="idle" aria-hidden="true" /> {idle} idle
        </span>
        <span>
          <i className="free" aria-hidden="true" /> {unassigned} unassigned
        </span>
        {per > 1 && <span>each mark is {per} seats</span>}
      </figcaption>
    </figure>
  );
}
