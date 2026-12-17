import { useEffect, useState } from 'react';
import { CircleCheck, CircleX, Hand, Sparkles } from 'lucide-react';
import { api, formatDuration, formatWhen, type Clip } from '../api.ts';
import { Button, ClipStatus, Panel, Pill, SourceLabel } from '../components/index.tsx';
import { Note, Result, useAction, useLoad } from '../ui.tsx';

const PATH: Record<Clip['reviewPath'], string> = { screened: 'Checked on the phone before upload', cameraperson: 'Sent by a Cameraperson, no phone check', unscreened: 'No phone check was run' };

export function Review() {
  const queue = useLoad(() => api<{ clips: Clip[] }>('GET', '/review/queue').then((r) => r.clips));
  const [selected, setSelected] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const action = useAction();
  const clip = queue.data?.find((c) => c.id === selected) ?? queue.data?.[0];
  useEffect(() => setReason(''), [clip?.id]);

  const decide = (decision: 'approve' | 'reject' | 'hold') =>
    action.run(async () => {
      if (!clip) return;
      await api('POST', `/review/${clip.id}/decision`, { decision, reason });
      setSelected(null);
      await queue.reload();
      return { approve: 'Approved.', reject: 'Rejected.', hold: 'Held.' }[decision];
    });

  return (
    <>
      <div className="head">
        <div>
          <h1>Review</h1>
          <p>Every clip is watched by a person before a Director, an Editor or a replay can use it. Your own clips are not shown here.</p>
        </div>
        <Button variant="secondary" size="small" onClick={() => void queue.reload()}>Refresh</Button>
      </div>
      {queue.error && <Note tone="danger">{queue.error}</Note>}
      <Result action={action} />
      {queue.data?.length === 0 && (
        <Panel>
          <div className="empty">
            <CircleCheck size={28} aria-hidden />
            <h3>Nothing waiting</h3>
            <p>New clips appear here as they arrive.</p>
          </div>
        </Panel>
      )}
      {clip && (
        <div className="review" style={{ marginTop: 16 }}>
          <div className="stack">
            <video key={clip.id} src={`/api/clips/${clip.id}/media`} controls playsInline aria-label={`${clip.title || 'Clip'} from ${clip.owner.name}`} />
            <Panel label="Clip details">
              <div className="stack">
                <div className="spread">
                  <h2>{clip.title || 'Untitled clip'}</h2>
                  <ClipStatus state={clip.state} />
                </div>
                <p>
                  {clip.owner.name} · {clip.eventName} · {formatDuration(clip.durationMs)} · {clip.width}×{clip.height} · received {formatWhen(clip.createdAt)}
                </p>
                <div className="row">
                  <SourceLabel origin={clip.sourceLabel === 'cameraperson' ? 'cameraperson' : 'participant'} />
                  <Pill tone={clip.reviewPath === 'screened' ? 'good' : 'muted'}>{PATH[clip.reviewPath]}</Pill>
                </div>
                {clip.state === 'held' && clip.reviewReason && <Note tone="warn">Held: {clip.reviewReason}</Note>}
                {clip.analysis && (
                  <div className="note">
                    <p className="row" style={{ color: 'var(--pp-ink)', fontWeight: 700, marginBottom: 6 }}>
                      <Sparkles size={16} aria-hidden /> Automated notes · {clip.analysis.provider} · {clip.analysis.model}
                    </p>
                    {clip.analysis.ok && clip.analysis.result ? (
                      <>
                        <p>{clip.analysis.result.summary}</p>
                        {clip.analysis.result.concerns.length > 0 && <p style={{ marginTop: 6 }}>Possible concerns: {clip.analysis.result.concerns.join('; ')}</p>}
                        <p className="pp-small" style={{ marginTop: 6 }}>From {clip.analysis.frames} still frames, without sound. Advice only: the decision is yours.</p>
                      </>
                    ) : (
                      <p>Screening did not run: {clip.analysis.error}</p>
                    )}
                  </div>
                )}
                <label className="field">
                  <span>Reason (needed to reject or hold; the contributor sees it)</span>
                  <textarea className="input" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
                </label>
                <div className="row">
                  <Button icon={<CircleCheck size={18} aria-hidden />} disabled={action.busy} onClick={() => void decide('approve')}>Approve</Button>
                  <Button variant="secondary" icon={<Hand size={18} aria-hidden />} disabled={action.busy || !reason.trim()} onClick={() => void decide('hold')}>Hold</Button>
                  <Button variant="danger" icon={<CircleX size={18} aria-hidden />} disabled={action.busy || !reason.trim()} onClick={() => void decide('reject')}>Reject</Button>
                </div>
              </div>
            </Panel>
          </div>
          <div className="queue" aria-label="Clips waiting">
            <p className="pp-micro">{queue.data!.length} waiting</p>
            {queue.data!.map((c) => (
              <button key={c.id} type="button" aria-pressed={c.id === clip.id} onClick={() => setSelected(c.id)}>
                <strong>{c.title || 'Untitled clip'}</strong>
                <span className="pp-small">{c.owner.name} · {formatDuration(c.durationMs)} · {c.state === 'held' ? 'Held' : 'Waiting'}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
