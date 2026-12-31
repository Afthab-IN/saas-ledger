import { useEffect, useRef } from 'react';

/** The 20-second explanation, in a native dialog so focus and Escape behave. */
export function About({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} className="about" aria-labelledby="about-title" onClose={onClose}>
      <h2 id="about-title">What this is</h2>
      <p>
        A ledger of every software subscription a 162-person clinic group pays for: what each one costs, how
        many seats are actually used, when it renews and who owns it.
      </p>
      <p>
        From that it finds money to take back (seats nobody uses, duplicate tools, plans that are too big,
        monthly billing that should be annual), warns before contracts auto-renew, and spots apps staff
        connected to their work accounts that nobody bought or vetted.
      </p>
      <p>
        Every saving on the statement is measured against the whole plan, so the lines always add up. The
        rules are unit tested. Cedarline Health is fictional and the data never leaves your browser.
      </p>
      <form method="dialog">
        <button className="btn" type="submit">
          Close
        </button>
      </form>
    </dialog>
  );
}
