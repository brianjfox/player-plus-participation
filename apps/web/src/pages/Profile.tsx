import { useState, type FormEvent } from 'react';
import { api, type User } from '../api.ts';
import { Button, Pill } from '../components/index.tsx';
import { Field, Result, useAction, useSession } from '../ui.tsx';

export function Profile() {
  const { user, setUser } = useSession();
  const [name, setName] = useState(user!.name);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const rename = useAction();
  const change = useAction();
  return (
    <>
      <div className="head">
        <div>
          <h1>Profile</h1>
          <p>{user!.email}</p>
        </div>
        <div className="row">
          <Pill tone={user!.role === 'admin' ? 'accent' : 'muted'}>{user!.role === 'admin' ? 'Administrator' : 'Member'}</Pill>
          {user!.badges.map((b) => <Pill key={b} tone="info">{b[0]!.toUpperCase() + b.slice(1)}</Pill>)}
        </div>
      </div>
      <div className="stack" style={{ maxWidth: 520 }}>
        <form className="pp-panel stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void rename.run(async () => { setUser((await api<{ user: User }>('PATCH', '/auth/me', { name })).user); return 'Saved.'; }); }}>
          <h2>Name</h2>
          <Field label="Shown beside your clips" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <Result action={rename} />
          <div><Button type="submit" size="small" disabled={rename.busy}>Save name</Button></div>
        </form>
        <form className="pp-panel stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void change.run(async () => { await api('POST', '/auth/password', { current, password }); setCurrent(''); setPassword(''); return 'Password changed. Other devices have been signed out.'; }); }}>
          <h2>Password</h2>
          <Field label="Current password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          <Field label="New password" type="password" autoComplete="new-password" required minLength={10} hint="At least 10 characters." value={password} onChange={(e) => setPassword(e.target.value)} />
          <Result action={change} />
          <div><Button type="submit" size="small" disabled={change.busy}>Change password</Button></div>
        </form>
      </div>
    </>
  );
}
