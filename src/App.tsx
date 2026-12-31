import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { Loading } from './components/Loading';
import { useStore } from './state/store';
import { NotFound } from './views/NotFound';
import { Statement } from './views/Statement';

const Ledger = lazy(() => import('./views/Ledger'));
const Tool = lazy(() => import('./views/Tool'));
const Renewals = lazy(() => import('./views/Renewals'));
const Unlisted = lazy(() => import('./views/Unlisted'));
const Spend = lazy(() => import('./views/Spend'));

export function App() {
  const { load } = useStore();
  return (
    <Shell>
      {load.status === 'loading' ? (
        <Loading />
      ) : load.status === 'error' ? (
        <section className="page narrow">
          <h1 className="page-title">The ledger could not open</h1>
          <p role="alert">{load.message}</p>
          <p>
            This demo keeps its data in the browser's IndexedDB. Private browsing sometimes blocks it. Try a
            normal window, then reload.
          </p>
        </section>
      ) : (
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Statement />} />
            <Route path="/ledger" element={<Ledger />} />
            <Route path="/ledger/new" element={<Tool />} />
            <Route path="/ledger/:id" element={<Tool />} />
            <Route path="/renewals" element={<Renewals />} />
            <Route path="/unlisted" element={<Unlisted />} />
            <Route path="/spend" element={<Spend />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      )}
    </Shell>
  );
}
