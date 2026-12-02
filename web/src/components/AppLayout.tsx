// written by: Kim Seng Srun, Derek Oum
// tested by: Paulen Chhun
// debugged by: Derek Oum
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { DemoBanner, Logo } from './ui';

const NAV = [
  { to: '/dashboard', label: 'Your feed', end: true },
  { to: '/dashboard/priorities', label: 'Priorities', end: false },
  { to: '/dashboard/notifications', label: 'Channels', end: false },
  { to: '/dashboard/history', label: 'History', end: false },
];

/** Only shown to admin accounts (UC-9 and pipeline status). */
const ADMIN_NAV = [
  { to: '/dashboard/admin/sources', label: 'Sources', end: false },
  { to: '/dashboard/admin/pipeline', label: 'Pipeline', end: false },
];

/** Shell for the signed-in pages: one bar with the wordmark, the sections, and the account. */
export function AppLayout() {
  const { account, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/', { replace: true });
  }

  const isAdmin = account?.role === 'admin';
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `relative whitespace-nowrap rounded-md px-3 py-2 text-sm font-semibold transition-colors ${
      isActive ? 'bg-ink text-white' : 'text-ink-mute hover:bg-ink/5 hover:text-ink'
    }`;

  return (
    <div className="min-h-screen">
      <DemoBanner mode={api.mode} />
      <header className="sticky top-0 z-30 border-b border-rule bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3 sm:px-6">
          <NavLink to="/dashboard" className="shrink-0"><Logo /></NavLink>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Sections">
            {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={linkClass}>{n.label}</NavLink>)}
            {isAdmin && (
              <>
                <span className="mx-2 h-5 w-px bg-rule" aria-hidden />
                <span className="sr-only">Administration</span>
                {ADMIN_NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={linkClass}>{n.label}</NavLink>)}
              </>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden max-w-[14rem] truncate text-sm text-ink-mute lg:inline">{account?.email}</span>
            <button className="btn-ghost px-3 py-1.5" onClick={handleLogout}>Log out</button>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-4 pb-2.5 md:hidden" aria-label="Sections">
          {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={linkClass}>{n.label}</NavLink>)}
          {isAdmin && ADMIN_NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={linkClass}>{n.label}</NavLink>)}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24 pt-10 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
