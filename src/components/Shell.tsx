import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useStore } from '../state/store';
import { About } from './About';

const NAV = [
  { to: '/', label: 'Statement', end: true },
  { to: '/ledger', label: 'Ledger' },
  { to: '/renewals', label: 'Renewals' },
  { to: '/unlisted', label: 'Unlisted apps' },
  { to: '/spend', label: 'Spend' },
];

export function Shell({ children }: { children: ReactNode }) {
  const { resetDemo, load } = useStore();
  const [armed, setArmed] = useState(false);
  const [toast, setToast] = useState('');
  const [aboutOpen, setAboutOpen] = useState(false);
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(''), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const reset = async () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    setArmed(false);
    await resetDemo();
    setToast('Demo data reset. The seeded ledger is back.');
  };

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="bar">
        <div className="bar-in">
          <NavLink to="/" className="brand" aria-label="SaaS Ledger, Cedarline Health. Go to the statement">
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-name">Ledger</span>
            <span className="brand-org">Cedarline Health</span>
          </NavLink>
          <nav aria-label="Main" className="nav">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className="nav-link">
                {n.label}
              </NavLink>
            ))}
          </nav>
          <button type="button" className="bar-about" onClick={() => setAboutOpen(true)}>
            About
          </button>
        </div>
        <div className="slot" aria-hidden="true" />
      </header>
      <main id="main" ref={main} tabIndex={-1}>
        {children}
      </main>
      <footer className="foot">
        <p>
          Cedarline Health is a fictional clinic group. Every tool, person and number is made up, and nothing
          leaves this browser.
        </p>
        <div className="foot-actions">
          {load.status === 'ready' && (
            <button
              type="button"
              className={`btn-quiet${armed ? ' armed' : ''}`}
              onClick={() => void reset()}
            >
              {armed ? 'Click again to reset' : 'Reset demo data'}
            </button>
          )}
          <a href="https://afthab-in.github.io/" rel="noopener">
            Built by Syed Afthab
          </a>
        </div>
      </footer>
      <div className="toast" role="status" aria-live="polite">
        {toast}
      </div>
      <About open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </>
  );
}
