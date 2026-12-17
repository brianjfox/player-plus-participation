import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, formatWhen, type AdminSettings as SettingsData, type AuditEntry, type General, type Inference, type Provider, type Smtp } from '../api.ts';
import { Button, Panel, Pill } from '../components/index.tsx';
import { Check, Field, Note, Result, useAction, useLoad, useSession } from '../ui.tsx';

type Tab = 'general' | 'email' | 'inference' | 'activity';
type Loaded = { settings: SettingsData; ffmpeg: boolean };

export function AdminSettings() {
  const [tab, setTab] = useState<Tab>('general');
  const loaded = useLoad(() => api<Loaded>('GET', '/admin/settings'));
  const tabs: [Tab, string][] = [['general', 'General'], ['email', 'Email (SMTP)'], ['inference', 'Inference providers'], ['activity', 'Activity']];
  return (
    <>
      <div className="head">
        <div>
          <h1>Settings</h1>
          <p>Server configuration. Changes apply at once.</p>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {loaded.error && <Note tone="danger">{loaded.error}</Note>}
      {loaded.data && tab === 'general' && <GeneralForm initial={loaded.data.settings.general} ffmpeg={loaded.data.ffmpeg} onSaved={loaded.reload} />}
      {loaded.data && tab === 'email' && <SmtpForm initial={loaded.data.settings.smtp} onSaved={loaded.reload} />}
      {loaded.data && tab === 'inference' && <InferenceForm initial={loaded.data.settings.inference} ffmpeg={loaded.data.ffmpeg} onSaved={loaded.reload} />}
      {tab === 'activity' && <Activity />}
    </>
  );
}

function GeneralForm({ initial, ffmpeg, onSaved }: { initial: General; ffmpeg: boolean; onSaved: () => Promise<void> }) {
  const { refreshConfig } = useSession();
  const [f, setF] = useState(initial);
  const action = useAction();
  const save = (e: FormEvent) => {
    e.preventDefault();
    void action.run(async () => {
      await api('PUT', '/admin/settings/general', f);
      await Promise.all([onSaved(), refreshConfig()]);
      return 'Saved.';
    });
  };
  return (
    <form className="pp-panel stack" onSubmit={save}>
      {!ffmpeg && <Note tone="warn">FFmpeg is not installed on the server. Clips are stored, but not checked for length, given previews or screened.</Note>}
      <div className="two">
        <Field label="Site name" required maxLength={60} value={f.siteName} onChange={(e) => setF({ ...f, siteName: e.target.value })} />
        <Field label="Public address" type="url" required hint="Used in links in emails, such as password resets." value={f.publicUrl} onChange={(e) => setF({ ...f, publicUrl: e.target.value })} />
        <Field label="Longest clip (seconds)" type="number" min={1} max={3600} required value={f.maxClipSeconds} onChange={(e) => setF({ ...f, maxClipSeconds: Number(e.target.value) })} />
        <Field label="Largest upload (MB)" type="number" min={1} max={20000} required value={f.maxUploadMb} onChange={(e) => setF({ ...f, maxUploadMb: Number(e.target.value) })} />
      </div>
      <Check label="Anyone can create an account" hint="When off, only administrators can add users." checked={f.allowRegistration} onChange={(allowRegistration) => setF({ ...f, allowRegistration })} />
      <Check label="Require the phone check before upload" hint="When on, uploads without a phone check are refused unless the sender has the Cameraperson badge. Browser uploads have no phone check, so this also turns them off for other members." checked={f.requireDeviceCheck} onChange={(requireDeviceCheck) => setF({ ...f, requireDeviceCheck })} />
      <Result action={action} />
      <div><Button type="submit" disabled={action.busy}>{action.busy ? 'Saving…' : 'Save'}</Button></div>
    </form>
  );
}

function SmtpForm({ initial, onSaved }: { initial: Smtp; onSaved: () => Promise<void> }) {
  const { user, refreshConfig } = useSession();
  const [f, setF] = useState<Smtp>({ ...initial, password: '' });
  const [to, setTo] = useState(user?.email ?? '');
  const action = useAction();
  const test = useAction();
  const body = () => ({ enabled: f.enabled, host: f.host, port: f.port, security: f.security, username: f.username, password: f.password, fromName: f.fromName, fromAddress: f.fromAddress });
  const save = (e: FormEvent) => {
    e.preventDefault();
    void action.run(async () => {
      await api('PUT', '/admin/settings/smtp', body());
      await Promise.all([onSaved(), refreshConfig()]);
      setF((x) => ({ ...x, password: '', passwordSet: x.passwordSet || !!x.password }));
      return 'Saved.';
    });
  };
  return (
    <div className="stack">
      <form className="pp-panel stack" onSubmit={save}>
        <Check label="Send email" hint="Used for password reset links. When off, reset links are written to the server log instead." checked={f.enabled} onChange={(enabled) => setF({ ...f, enabled })} />
        <div className="two">
          <Field label="SMTP host" placeholder="smtp.example.com" required={f.enabled} value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} />
          <Field label="Port" type="number" min={1} max={65535} required value={f.port} onChange={(e) => setF({ ...f, port: Number(e.target.value) })} />
          <label className="field">
            <span>Security</span>
            <select className="input" value={f.security} onChange={(e) => setF({ ...f, security: e.target.value as Smtp['security'] })}>
              <option value="starttls">STARTTLS (usually port 587)</option>
              <option value="tls">TLS (usually port 465)</option>
              <option value="none">None (local testing only)</option>
            </select>
          </label>
          <Field label="Username" autoComplete="off" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
          <Field label="Password" type="password" autoComplete="new-password" placeholder={f.passwordSet ? 'Saved. Leave blank to keep it.' : ''} hint="Stored encrypted. Never shown again." value={f.password ?? ''} onChange={(e) => setF({ ...f, password: e.target.value })} />
          <Field label="From name" value={f.fromName} onChange={(e) => setF({ ...f, fromName: e.target.value })} />
          <Field label="From address" type="email" required={f.enabled} value={f.fromAddress} onChange={(e) => setF({ ...f, fromAddress: e.target.value })} />
        </div>
        <Result action={action} />
        <div><Button type="submit" disabled={action.busy}>{action.busy ? 'Saving…' : 'Save'}</Button></div>
      </form>
      <Panel label="Send a test message">
        <div className="stack">
          <h3>Send a test message</h3>
          <p className="pp-small">Uses the values in the form above, saved or not.</p>
          <div className="row">
            <input className="input" style={{ maxWidth: 340 }} type="email" aria-label="Send test to" value={to} onChange={(e) => setTo(e.target.value)} />
            <Button variant="secondary" size="small" disabled={test.busy || !to} onClick={() => void test.run(async () => { await api('POST', '/admin/settings/smtp/test', { to, smtp: { ...body(), enabled: true } }); return `Sent to ${to}. Check the inbox.`; })}>
              {test.busy ? 'Sending…' : 'Send test'}
            </Button>
          </div>
          <Result action={test} />
        </div>
      </Panel>
    </div>
  );
}

const KIND: Record<Provider['kind'], { label: string; url: string; model: string }> = {
  anthropic: { label: 'Anthropic (Claude)', url: 'Leave blank for api.anthropic.com', model: 'claude-opus-5-5' },
  openai: { label: 'OpenAI', url: 'Leave blank for api.openai.com', model: '' },
  openai_compatible: { label: 'OpenAI-compatible (Ollama, vLLM, LM Studio…)', url: 'http://localhost:11434/v1', model: '' },
};

function InferenceForm({ initial, ffmpeg, onSaved }: { initial: Inference; ffmpeg: boolean; onSaved: () => Promise<void> }) {
  const [providers, setProviders] = useState<(Provider & { key: string })[]>(initial.providers.map((p) => ({ ...p, apiKey: '', key: p.id! })));
  const [task, setTask] = useState(initial.tasks.clipScreening);
  const [models, setModels] = useState<string[]>([]);
  const [results, setResults] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [testing, setTesting] = useState('');
  const action = useAction();
  const list = useAction();
  useEffect(() => {
    setProviders(initial.providers.map((p) => ({ ...p, apiKey: '', key: p.id! })));
    setTask(initial.tasks.clipScreening);
  }, [initial]);

  const patch = (key: string, change: Partial<Provider>) => setProviders((all) => all.map((p) => (p.key === key ? { ...p, ...change } : p)));
  const wire = ({ key: _key, apiKeySet: _set, ...p }: Provider & { key: string }) => p;
  const test = async (p: Provider & { key: string }) => {
    setTesting(p.key);
    try {
      const r = await api<{ message: string }>('POST', '/admin/inference/test', { provider: wire(p), model: task.providerId === p.id ? task.model : '' });
      setResults((x) => ({ ...x, [p.key]: { ok: true, text: r.message } }));
    } catch (e) {
      setResults((x) => ({ ...x, [p.key]: { ok: false, text: e instanceof Error ? e.message : 'Failed' } }));
    }
    setTesting('');
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    void action.run(async () => {
      await api('PUT', '/admin/settings/inference', { providers: providers.map(wire), tasks: { clipScreening: task } });
      await onSaved();
      return 'Saved.';
    });
  };
  const saved = providers.filter((p) => p.id);
  const chosen = saved.find((p) => p.id === task.providerId);

  return (
    <form className="stack" onSubmit={save}>
      <div className="spread">
        <p>Services the server may call for automated help. Keys are stored encrypted and never shown again.</p>
        <Button variant="secondary" size="small" icon={<Plus size={16} aria-hidden />} onClick={() => setProviders([...providers, { key: `new-${Date.now()}`, name: 'Claude', kind: 'anthropic', baseUrl: '', apiKey: '', enabled: true }])}>Add provider</Button>
      </div>
      {providers.length === 0 && <Panel><div className="empty"><h3>No providers yet</h3><p>Add one to turn on automated clip screening.</p></div></Panel>}
      {providers.map((p) => (
        <Panel key={p.key} label={`Provider ${p.name}`}>
          <div className="stack">
            <div className="two">
              <Field label="Name" required maxLength={60} value={p.name} onChange={(e) => patch(p.key, { name: e.target.value })} />
              <label className="field">
                <span>Type</span>
                <select className="input" value={p.kind} onChange={(e) => patch(p.key, { kind: e.target.value as Provider['kind'] })}>
                  {Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </label>
              <Field label="API key" type="password" autoComplete="new-password" placeholder={p.apiKeySet ? 'Saved. Leave blank to keep it.' : p.kind === 'openai_compatible' ? 'Optional for local servers' : ''} value={p.apiKey ?? ''} onChange={(e) => patch(p.key, { apiKey: e.target.value })} />
              <Field label="Base URL" placeholder={KIND[p.kind].url} required={p.kind === 'openai_compatible'} value={p.baseUrl} onChange={(e) => patch(p.key, { baseUrl: e.target.value })} />
            </div>
            <div className="spread">
              <Check label="Enabled" checked={p.enabled} onChange={(enabled) => patch(p.key, { enabled })} />
              <div className="row">
                <Button variant="secondary" size="small" disabled={testing === p.key} onClick={() => void test(p)}>{testing === p.key ? 'Testing…' : 'Test connection'}</Button>
                <Button variant="danger" size="small" icon={<Trash2 size={16} aria-hidden />} onClick={() => setProviders(providers.filter((x) => x.key !== p.key))}>Remove</Button>
              </div>
            </div>
            {results[p.key] && <Note tone={results[p.key]!.ok ? 'good' : 'danger'}>{results[p.key]!.text}</Note>}
          </div>
        </Panel>
      ))}

      <Panel label="Clip screening">
        <div className="stack">
          <div className="spread">
            <h2>Clip screening</h2>
            <Pill tone={task.enabled ? 'good' : 'muted'}>{task.enabled ? 'On' : 'Off'}</Pill>
          </div>
          <p>After a clip arrives, a few still frames are sent to the chosen provider, and its notes are shown to Reviewers beside the clip. It is advice only: a person still makes every decision, and contributors do not see the notes.</p>
          {!ffmpeg && <Note tone="warn">Needs FFmpeg on the server to take frames.</Note>}
          <Check label="Screen new clips" checked={task.enabled} onChange={(enabled) => setTask({ ...task, enabled })} />
          <div className="two">
            <label className="field">
              <span>Provider</span>
              <select className="input" value={task.providerId ?? ''} onChange={(e) => { setTask({ ...task, providerId: e.target.value || null, model: KIND[saved.find((p) => p.id === e.target.value)?.kind ?? 'openai'].model || task.model }); setModels([]); }}>
                <option value="">Choose…</option>
                {saved.map((p) => <option key={p.id} value={p.id}>{p.name}{p.enabled ? '' : ' (disabled)'}</option>)}
              </select>
              {providers.some((p) => !p.id) && <small>Save first to choose a provider you have just added.</small>}
            </label>
            <label className="field">
              <span>Model</span>
              <input className="input" list="pp-models" required={task.enabled} value={task.model} placeholder={chosen ? KIND[chosen.kind].model : ''} onChange={(e) => setTask({ ...task, model: e.target.value })} />
              <datalist id="pp-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
              <small>Must accept images.</small>
            </label>
            <Field label="Frames per clip" type="number" min={1} max={8} required value={task.frames} onChange={(e) => setTask({ ...task, frames: Number(e.target.value) })} />
          </div>
          <div>
            <Button variant="secondary" size="small" disabled={!chosen || list.busy} onClick={() => void list.run(async () => { const r = await api<{ models: string[] }>('POST', '/admin/inference/models', { providerId: chosen!.id }); setModels(r.models); return `${r.models.length} models available. Start typing in the Model box to pick one.`; })}>
              {list.busy ? 'Loading…' : 'Load model list'}
            </Button>
          </div>
          <Result action={list} />
        </div>
      </Panel>
      <Result action={action} />
      <div><Button type="submit" disabled={action.busy}>{action.busy ? 'Saving…' : 'Save'}</Button></div>
    </form>
  );
}

function Activity() {
  const log = useLoad(() => api<{ entries: AuditEntry[] }>('GET', '/admin/audit').then((r) => r.entries));
  return (
    <Panel label="Activity">
      {log.error && <Note tone="danger">{log.error}</Note>}
      <div className="scroll">
        <table className="list">
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead>
          <tbody>
            {log.data?.map((e) => (
              <tr key={e.id}><td className="pp-small">{formatWhen(e.at)}</td><td>{e.actor ?? 'System'}</td><td><code>{e.action}</code></td><td className="pp-small">{e.detail}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
