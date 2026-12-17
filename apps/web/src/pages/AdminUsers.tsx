import { useRef, useState, type FormEvent } from 'react';
import { UserPlus } from 'lucide-react';
import { api, BADGES, formatWhen, type Badge, type User } from '../api.ts';
import { Button, Panel, Pill } from '../components/index.tsx';
import { Check, Field, Note, Result, useAction, useLoad, useSession } from '../ui.tsx';

const BADGE_HELP: Record<Badge, string> = {
  reviewer: 'Can approve, reject or hold other people’s clips.',
  cameraperson: 'Trusted to film: clips skip the phone check. Still reviewed.',
  editor: 'Can build cuts from approved footage.',
  director: 'Can run the live programme.',
};

export function AdminUsers() {
  const me = useSession().user!;
  const users = useLoad(() => api<{ users: User[] }>('GET', '/admin/users').then((r) => r.users));
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const [form, setForm] = useState({ email: '', name: '', password: '', role: 'member' as User['role'], badges: [] as Badge[], disabled: false });
  const dialog = useRef<HTMLDialogElement>(null);
  const action = useAction();
  const signOut = useAction();

  const open = (target: User | 'new') => {
    setEditing(target);
    setForm(target === 'new' ? { email: '', name: '', password: '', role: 'member', badges: [], disabled: false } : { email: target.email, name: target.name, password: '', role: target.role, badges: target.badges, disabled: target.disabled });
    dialog.current?.showModal();
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    void action.run(async () => {
      if (editing === 'new') await api('POST', '/admin/users', { email: form.email, name: form.name, password: form.password, role: form.role, badges: form.badges });
      else if (editing) await api('PATCH', `/admin/users/${editing.id}`, { name: form.name, role: form.role, badges: form.badges, disabled: form.disabled, ...(form.password ? { password: form.password } : {}) });
      dialog.current?.close();
      await users.reload();
    });
  };
  const self = editing !== 'new' && editing?.id === me.id;

  return (
    <>
      <div className="head">
        <div>
          <h1>Users</h1>
          <p>Accounts, roles and badges.</p>
        </div>
        <Button icon={<UserPlus size={18} aria-hidden />} onClick={() => open('new')}>Add user</Button>
      </div>
      {users.error && <Note tone="danger">{users.error}</Note>}
      <Result action={signOut} />
      <Panel label="Users">
        <div className="scroll">
          <table className="list">
            <thead>
              <tr><th>Name</th><th>Email</th><th>Role</th><th>Badges</th><th>Last sign-in</th><th><span className="sr">Actions</span></th></tr>
            </thead>
            <tbody>
              {users.data?.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.name}</strong>{u.id === me.id && <span className="pp-small"> (you)</span>}</td>
                  <td>{u.email}</td>
                  <td>
                    <div className="row">
                      <Pill tone={u.role === 'admin' ? 'accent' : 'muted'}>{u.role === 'admin' ? 'Administrator' : 'Member'}</Pill>
                      {u.disabled && <Pill tone="danger">Disabled</Pill>}
                    </div>
                  </td>
                  <td><div className="row">{u.badges.length ? u.badges.map((b) => <Pill key={b} tone="info">{b[0]!.toUpperCase() + b.slice(1)}</Pill>) : <span className="pp-small">None</span>}</div></td>
                  <td className="pp-small">{formatWhen(u.lastLoginAt)}</td>
                  <td><Button variant="secondary" size="small" onClick={() => open(u)}>Edit</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <dialog className="modal" ref={dialog} aria-labelledby="user-dialog-title">
        <form className="stack" onSubmit={save}>
          <h2 id="user-dialog-title">{editing === 'new' ? 'Add user' : `Edit ${editing?.name ?? ''}`}</h2>
          <Field label="Email" type="email" required disabled={editing !== 'new'} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Field label="Name" required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Field label={editing === 'new' ? 'Password' : 'New password'} type="password" autoComplete="new-password" required={editing === 'new'} minLength={10} hint={editing === 'new' ? 'At least 10 characters. Tell the person; it is not emailed.' : 'Leave blank to keep the current password. Setting one signs them out everywhere.'} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <label className="field">
            <span>Role</span>
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as User['role'] })}>
              <option value="member">Member</option>
              <option value="admin">Administrator (manages users, events and settings)</option>
            </select>
          </label>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="field"><span style={{ fontSize: 13, fontWeight: 600, color: 'var(--pp-muted)' }}>Badges</span></legend>
            {BADGES.map((b) => (
              <Check key={b} label={b[0]!.toUpperCase() + b.slice(1)} hint={BADGE_HELP[b]} checked={form.badges.includes(b)} onChange={(on) => setForm({ ...form, badges: on ? [...form.badges, b] : form.badges.filter((x) => x !== b) })} />
            ))}
          </fieldset>
          {editing !== 'new' && <Check label="Account disabled" hint={self ? 'You cannot disable your own account.' : 'Cannot sign in. Their clips stay as they are.'} disabled={self} checked={form.disabled} onChange={(disabled) => setForm({ ...form, disabled })} />}
          <Result action={action} />
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Button variant="quiet" size="small" onClick={() => dialog.current?.close()}>Cancel</Button>
            <Button type="submit" size="small" disabled={action.busy}>{action.busy ? 'Saving…' : 'Save'}</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
