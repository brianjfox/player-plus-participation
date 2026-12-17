import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { CalendarDays, ClipboardCheck, Film, LogOut, MonitorPlay, Settings, UserRound, Users } from 'lucide-react';
import { api, ApiError, type Config, type User } from './api.ts';
import { Button } from './components/index.tsx';
import { AdminEvents } from './pages/AdminEvents.tsx';
import { AdminSettings } from './pages/AdminSettings.tsx';
import { AdminUsers } from './pages/AdminUsers.tsx';
import { Auth } from './pages/Auth.tsx';
import { Clips } from './pages/Clips.tsx';
import { Profile } from './pages/Profile.tsx';
import { Review } from './pages/Review.tsx';
import { Watch } from './pages/Watch.tsx';
import { Note, SessionContext } from './ui.tsx';

const useRoute = () => {
  const read = () => window.location.hash.replace(/^#/, '') || '/';
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
};

export function App() {
  const route = useRoute();
  const [config, setConfig] = useState<Config | null>(null);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState('');
  const refreshConfig = useCallback(async () => setConfig(await api<Config>('GET', '/config')), []);

  useEffect(() => {
    refreshConfig().catch((e) => setError(e.message));
    api<{ user: User }>('GET', '/auth/me').then(
      (r) => setUser(r.user),
      (e) => (e instanceof ApiError && e.status === 401 ? setUser(null) : setError(e.message)),
    );
  }, [refreshConfig]);
  useEffect(() => {
    if (config) document.title = config.siteName;
  }, [config]);

  if (error) return <main className="auth"><div><Note tone="danger">{error}</Note><Button variant="secondary" onClick={() => window.location.reload()}>Try again</Button></div></main>;
  if (!config || user === undefined) return <main className="auth" aria-busy="true"><p>Loading…</p></main>;

  const session = { user, config, setUser, refreshConfig };
  if (!user || route.startsWith('/reset')) return <SessionContext.Provider value={session}><Auth route={route} /></SessionContext.Provider>;

  const canReview = user.role === 'admin' || user.badges.includes('reviewer');
  const admin = user.role === 'admin';
  const pages: { path: string; label: string; icon: ReactNode; page: ReactNode; show: boolean; group?: string }[] = [
    { path: '/', label: 'My clips', icon: <Film size={19} aria-hidden />, page: <Clips />, show: true },
    { path: '/watch', label: 'Watch', icon: <MonitorPlay size={19} aria-hidden />, page: <Watch />, show: true },
    { path: '/review', label: 'Review', icon: <ClipboardCheck size={19} aria-hidden />, page: <Review />, show: canReview },
    { path: '/admin/users', label: 'Users', icon: <Users size={19} aria-hidden />, page: <AdminUsers />, show: admin, group: 'Administration' },
    { path: '/admin/events', label: 'Events', icon: <CalendarDays size={19} aria-hidden />, page: <AdminEvents />, show: admin },
    { path: '/admin/settings', label: 'Settings', icon: <Settings size={19} aria-hidden />, page: <AdminSettings />, show: admin },
    { path: '/profile', label: 'Profile', icon: <UserRound size={19} aria-hidden />, page: <Profile />, show: true, group: 'Account' },
  ];
  const current = pages.find((p) => p.show && p.path === route.split('?')[0]) ?? pages[0]!;
  const signOut = async () => {
    await api('POST', '/auth/logout').catch(() => {});
    window.location.hash = '#/';
    setUser(null);
  };

  return (
    <SessionContext.Provider value={session}>
      <div className="shell">
        <nav className="side" aria-label="Main">
          <div className="brand">{config.siteName}</div>
          {pages.filter((p) => p.show).map((p) => (
            <span key={p.path} style={{ display: 'contents' }}>
              {p.group && <p className="pp-micro group">{p.group}</p>}
              <a href={`#${p.path}`} aria-current={p === current ? 'page' : undefined}>{p.icon}{p.label}</a>
            </span>
          ))}
          <div className="who">
            <div>
              <strong style={{ display: 'block' }}>{user.name}</strong>
              <span className="pp-small">{user.email}</span>
            </div>
            <Button variant="secondary" size="small" icon={<LogOut size={16} aria-hidden />} onClick={() => void signOut()}>Sign out</Button>
          </div>
        </nav>
        <main className="main" key={current.path}>{current.page}</main>
      </div>
    </SessionContext.Provider>
  );
}
