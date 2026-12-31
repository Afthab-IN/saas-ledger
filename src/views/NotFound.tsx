import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <section className="page narrow lost">
      <p className="lost-code" aria-hidden="true">
        VOID
      </p>
      <h1 className="page-title">No such page on this statement</h1>
      <p>The address does not match anything in the ledger.</p>
      <p>
        <Link to="/">Back to the statement</Link>
      </p>
    </section>
  );
}
