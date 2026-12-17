import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { api, IS_DEMO, SETTINGS_CHANGED } from '../lib/api';
import { Loading } from './ui';

const NAV = [
  { to: '/', label: 'Overview', end: true },
  { to: '/clients', label: 'Clients' },
  { to: '/rates', label: 'Rates' },
  { to: '/pickups', label: 'Pick-ups' },
  { to: '/invoices', label: 'Invoices' },
  { to: '/payments', label: 'Payments' },
  { to: '/settings', label: 'Settings' }
];

export default function Layout() {
  const [company, setCompany] = useState('');

  useEffect(() => {
    const load = () => api.get('/settings').then((res) => setCompany(res.data?.companyName || '')).catch(() => {});
    load();
    window.addEventListener(SETTINGS_CHANGED, load);
    return () => window.removeEventListener(SETTINGS_CHANGED, load);
  }, []);

  return (
    <>
    {IS_DEMO && <DemoBanner />}
    <div className="flex min-h-screen flex-col bg-paper md:flex-row print:bg-white">
      <aside className="flex flex-col gap-6 border-b border-line px-5 py-5 md:w-60 md:shrink-0 md:gap-10 md:border-r md:border-b-0 md:px-6 md:py-8 print:hidden">
        <div>
          <p className="text-[15px] font-semibold tracking-[-0.01em]">{company || 'Billing'}</p>
          <p className="text-xs text-muted">Courier billing</p>
        </div>

        <nav aria-label="Main" className="-mx-2 flex flex-wrap md:mx-0 md:flex-col">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex min-h-11 items-center gap-2.5 rounded-md px-2 md:px-0 ${
                  isActive ? 'font-medium text-ink' : 'text-muted hover:text-ink md:pl-[15px]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <span aria-hidden="true" className="size-[5px] rounded-full bg-ink" />}
                  {item.label}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <p className="mt-auto hidden text-xs text-muted md:block">Data saved on this PC</p>
      </aside>

      <main className="min-w-0 flex-1 px-5 pt-8 pb-16 md:px-14 md:pt-10 print:p-0">
        <div className="max-w-[1120px]">
          <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
    </div>
    </>
  );
}

// Shown only in the live demo build.
function DemoBanner() {
  const reset = () => {
    if (confirm('Reset the demo? Your changes are removed and the sample data is loaded again.')) {
      import('#demo').then((m) => m.resetDemo());
    }
  };
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b border-line bg-white px-5 py-2 text-[13px] text-muted print:hidden">
      <span>Live demo with sample data. Your changes stay in this browser.</span>
      <span className="flex gap-1">
        <button type="button" onClick={reset} className="h-8 rounded-md px-2 text-ink underline decoration-field underline-offset-4 hover:decoration-ink">Reset demo</button>
        <a href="https://github.com/Yuvi-Sharma07/Billing-Software" className="inline-flex h-8 items-center rounded-md px-2 text-ink underline decoration-field underline-offset-4 hover:decoration-ink">Source on GitHub</a>
      </span>
    </div>
  );
}
