import { useEffect, useState, type FormEvent } from 'react';
import { api, type User } from '../api.ts';
import { Button } from '../components/index.tsx';
import { Field, Note, Result, useAction, useSession } from '../ui.tsx';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

export function Auth({ route }: { route: string }) {
  const { config, setUser } = useSession();
  const token = new URLSearchParams(route.split('?')[1] ?? '').get('token') ?? '';
  const [mode, setMode] = useState<Mode>(route.startsWith('/reset') && token ? 'reset' : 'login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const action = useAction();
  // A reset link can arrive while this page is already open.
  useEffect(() => {
    if (route.startsWith('/reset') && token) setMode('reset');
  }, [route, token]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void action.run(async () => {
      if (mode === 'forgot') {
        await api('POST', '/auth/forgot', { email });
        return config.emailEnabled
          ? 'If that email has an account, a reset link is on its way.'
          : 'Email is not set up on this server, so the reset link was written to the server log. Ask your administrator.';
      }
      if (mode === 'reset') {
        await api('POST', '/auth/reset', { token, password });
        window.location.hash = '#/';
        setPassword('');
        setMode('login');
        return 'Password changed. Sign in with your new password.';
      }
      const { user } = await api<{ user: User }>('POST', mode === 'login' ? '/auth/login' : '/auth/register', mode === 'login' ? { email, password } : { email, name, password });
      setUser(user);
    });
  };

  const title = { login: 'Sign in', register: 'Create your account', forgot: 'Reset your password', reset: 'Choose a new password' }[mode];
  return (
    <main className="auth">
      <div>
        <div>
          <p className="pp-micro">{config.siteName}</p>
          <h1>{title}</h1>
        </div>
        <form className="pp-panel stack" onSubmit={submit}>
          {mode !== 'reset' && <Field label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}
          {mode === 'register' && <Field label="Name" autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}
          {mode !== 'forgot' && (
            <Field
              label={mode === 'reset' ? 'New password' : 'Password'}
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={mode === 'login' ? undefined : 10}
              hint={mode === 'login' ? undefined : 'At least 10 characters.'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
          <Result action={action} />
          <Button type="submit" disabled={action.busy}>
            {action.busy ? 'Working…' : { login: 'Sign in', register: 'Create account', forgot: 'Send reset link', reset: 'Change password' }[mode]}
          </Button>
        </form>
        <div className="row" style={{ justifyContent: 'center' }}>
          {mode !== 'login' && <Button variant="quiet" size="small" onClick={() => setMode('login')}>Sign in instead</Button>}
          {mode === 'login' && config.allowRegistration && <Button variant="quiet" size="small" onClick={() => setMode('register')}>Create an account</Button>}
          {mode === 'login' && <Button variant="quiet" size="small" onClick={() => setMode('forgot')}>Forgot password</Button>}
        </div>
        {mode === 'register' && !config.allowRegistration && <Note tone="warn">Registration is closed. Ask an administrator for an account.</Note>}
      </div>
    </main>
  );
}
