import { useRef, useState, type FormEvent } from 'react';
import { CalendarPlus } from 'lucide-react';
import { api, formatWhen, type EventInfo } from '../api.ts';
import { Button, Panel, Pill } from '../components/index.tsx';
import { Check, Field, Note, Result, useAction, useLoad } from '../ui.tsx';

const toLocal = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function AdminEvents() {
  const events = useLoad(() => api<{ events: EventInfo[] }>('GET', '/events').then((r) => r.events));
  const [editing, setEditing] = useState<EventInfo | 'new' | null>(null);
  const [form, setForm] = useState({ name: '', venue: '', startsAt: '', endsAt: '', captureOpen: true, terms: '' });
  const dialog = useRef<HTMLDialogElement>(null);
  const action = useAction();

  const open = (target: EventInfo | 'new') => {
    setEditing(target);
    const now = Date.now();
    setForm(target === 'new' ? { name: '', venue: '', startsAt: toLocal(now), endsAt: toLocal(now + 3 * 3600_000), captureOpen: true, terms: '' } : { name: target.name, venue: target.venue, startsAt: toLocal(target.startsAt), endsAt: toLocal(target.endsAt), captureOpen: target.captureOpen, terms: target.terms });
    dialog.current?.showModal();
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    void action.run(async () => {
      const body = { ...form, startsAt: new Date(form.startsAt).getTime(), endsAt: new Date(form.endsAt).getTime() };
      if (editing === 'new') await api('POST', '/admin/events', body);
      else if (editing) await api('PATCH', `/admin/events/${editing.id}`, body);
      dialog.current?.close();
      await events.reload();
    });
  };

  return (
    <>
      <div className="head">
        <div>
          <h1>Events</h1>
          <p>Shows that members can send footage to.</p>
        </div>
        <Button icon={<CalendarPlus size={18} aria-hidden />} onClick={() => open('new')}>Add event</Button>
      </div>
      {events.error && <Note tone="danger">{events.error}</Note>}
      <Panel label="Events">
        <div className="scroll">
          <table className="list">
            <thead>
              <tr><th>Event</th><th>Starts</th><th>Ends</th><th>Footage</th><th><span className="sr">Actions</span></th></tr>
            </thead>
            <tbody>
              {events.data?.map((e) => (
                <tr key={e.id}>
                  <td><strong>{e.name}</strong><div className="pp-small">{e.venue}</div></td>
                  <td className="pp-small">{formatWhen(e.startsAt)}</td>
                  <td className="pp-small">{formatWhen(e.endsAt)}</td>
                  <td><Pill tone={e.captureOpen ? 'good' : 'muted'}>{e.captureOpen ? 'Accepting' : 'Closed'}</Pill></td>
                  <td><Button variant="secondary" size="small" onClick={() => open(e)}>Edit</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <dialog className="modal" ref={dialog} aria-labelledby="event-dialog-title">
        <form className="stack" onSubmit={save}>
          <h2 id="event-dialog-title">{editing === 'new' ? 'Add event' : 'Edit event'}</h2>
          <Field label="Name" required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Field label="Venue" maxLength={120} value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} />
          <div className="two">
            <Field label="Starts" type="datetime-local" required value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
            <Field label="Ends" type="datetime-local" required value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
          </div>
          <label className="field">
            <span>Terms shown before filming</span>
            <textarea className="input" maxLength={5000} value={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.value })} />
          </label>
          <Check label="Accepting footage" hint="When off, uploads for this event are refused." checked={form.captureOpen} onChange={(captureOpen) => setForm({ ...form, captureOpen })} />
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
