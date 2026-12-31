/** Shown while IndexedDB opens: an empty roll of paper, the same shape as the receipt. */
export function Loading() {
  return (
    <div className="loading" role="status" aria-live="polite">
      <div className="loading-paper" aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} />
        ))}
      </div>
      <p>Opening the ledger</p>
    </div>
  );
}
