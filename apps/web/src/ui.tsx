/** Small shared pieces: session context, form fields, notices and a request hook. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import type { Config, User } from './api.ts';

export interface Session { user: User | null; config: Config; setUser: (u: User | null) => void; refreshConfig: () => Promise<void> }
export const SessionContext = createContext<Session | null>(null);
export const useSession = () => useContext(SessionContext)!;

export function Field({ label, hint, ...rest }: { label: string; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="field">
      <span>{label}</span>
      <input className="input" {...rest} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Check({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

export function Note({ tone, children }: { tone?: 'danger' | 'good' | 'warn'; children: ReactNode }) {
  return (
    <div className="note" data-tone={tone} role={tone === 'danger' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

/** Loads data, and reloads on demand. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const fn = useRef(load);
  fn.current = load;
  const reload = useCallback(async () => {
    try {
      setData(await fn.current());
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load');
    }
  }, []);
  useEffect(() => void reload(), deps); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, reload, setData };
}

/** Runs an action with busy and error state, for buttons and forms. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const run = async (action: () => Promise<string | void>) => {
    setBusy(true);
    setError('');
    setDone('');
    try {
      setDone((await action()) ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, done, run };
}

export function Result({ action }: { action: { error: string; done: string } }) {
  if (action.error) return <Note tone="danger">{action.error}</Note>;
  if (action.done) return <Note tone="good">{action.done}</Note>;
  return null;
}
