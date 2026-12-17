import { useEffect, useRef, useState } from 'react';
import { Film, Play, Upload } from 'lucide-react';
import { api, formatBytes, formatDuration, formatWhen, uploadClip, type Clip, type EventInfo } from '../api.ts';
import { Button, ClipStatus, Panel, Pill, Progress, SourceLabel } from '../components/index.tsx';
import { Note, Result, useAction, useLoad, useSession } from '../ui.tsx';

export function ClipCard({ clip, children }: { clip: Clip; children?: React.ReactNode }) {
  const [playing, setPlaying] = useState(false);
  const hidden = !clip.mine && (clip.state === 'withdrawn' || clip.state === 'rejected');
  return (
    <article className="pp-panel clip">
      <div className="media">
        {playing ? (
          <video src={`/api/clips/${clip.id}/media`} controls autoPlay playsInline aria-label={`${clip.title || 'Clip'} video`} />
        ) : (
          <>
            {clip.hasThumb ? <img src={`/api/clips/${clip.id}/thumb`} alt="" /> : <Film size={30} aria-hidden />}
            {!hidden && (
              <button type="button" aria-label={`Play ${clip.title || 'clip'}`} onClick={() => setPlaying(true)}>
                <span><Play size={22} aria-hidden /></span>
              </button>
            )}
          </>
        )}
      </div>
      <div className="body">
        <div className="spread">
          <h3>{clip.title || 'Untitled clip'}</h3>
          <ClipStatus state={clip.state} />
        </div>
        <p className="pp-small">
          {clip.eventName} · {formatDuration(clip.durationMs)} · {formatBytes(clip.sizeBytes)} · {formatWhen(clip.createdAt)}
        </p>
        <div className="row">
          <SourceLabel origin={clip.sourceLabel === 'cameraperson' ? 'cameraperson' : 'participant'} />
          {clip.processing === 'pending' && <Pill tone="muted">Preparing preview</Pill>}
          {clip.processing === 'failed' && <Pill tone="warn">Preview unavailable</Pill>}
        </div>
        {clip.reviewReason && clip.state !== 'approved' && <Note tone={clip.state === 'rejected' ? 'danger' : 'warn'}>Reviewer’s note: {clip.reviewReason}</Note>}
        {children}
      </div>
    </article>
  );
}

export function Clips() {
  const { config } = useSession();
  const clips = useLoad(() => api<{ clips: Clip[] }>('GET', '/clips?scope=mine').then((r) => r.clips));
  const events = useLoad(() => api<{ events: EventInfo[] }>('GET', '/events').then((r) => r.events.filter((e) => e.captureOpen)));
  const [eventId, setEventId] = useState('');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const upload = useAction();
  const withdraw = useAction();
  const event = events.data?.find((e) => e.id === eventId) ?? events.data?.[0];
  const tooBig = file !== null && file.size > config.maxUploadMb * 1024 * 1024;

  // Previews are made after receipt; look again while any are still being prepared.
  const preparing = clips.data?.some((c) => c.processing === 'pending') ?? false;
  useEffect(() => {
    if (!preparing) return;
    const t = setInterval(() => void clips.reload(), 2500);
    return () => clearInterval(t);
  }, [preparing]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = () =>
    upload.run(async () => {
      if (!file || !event) return;
      setProgress(0);
      try {
        await uploadClip(file, event.id, title.trim(), setProgress);
      } finally {
        setProgress(null);
      }
      setFile(null);
      setTitle('');
      if (picker.current) picker.current.value = '';
      await clips.reload();
      return 'Received. A Reviewer checks every clip before it can be used.';
    });

  return (
    <>
      <div className="head">
        <div>
          <h1>My clips</h1>
          <p>Send footage from an event and follow it through review.</p>
        </div>
      </div>
      <div className="stack">
        <Panel label="Upload a clip">
          <div className="stack">
            <h2>Upload a clip</h2>
            {events.data?.length === 0 ? (
              <Note tone="warn">No event is accepting footage right now.</Note>
            ) : (
              <>
                <div className="two">
                  <label className="field">
                    <span>Event</span>
                    <select className="input" value={event?.id ?? ''} onChange={(e) => setEventId(e.target.value)} disabled={upload.busy}>
                      {events.data?.map((e) => <option key={e.id} value={e.id}>{e.name}{e.venue ? ` · ${e.venue}` : ''}</option>)}
                    </select>
                  </label>
                  <label className="field">
                    <span>Title (optional)</span>
                    <input className="input" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} disabled={upload.busy} placeholder="Bass solo from the balcony" />
                  </label>
                </div>
                {event?.terms && <p className="pp-small">{event.terms}</p>}
                <label className="field">
                  <span>Video file</span>
                  <input ref={picker} className="input" type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm" disabled={upload.busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                  <small>Up to {config.maxClipSeconds} seconds and {config.maxUploadMb} MB. If the connection drops, choose the same file again and the upload carries on from where it stopped.</small>
                </label>
                {tooBig && <Note tone="danger">This file is {formatBytes(file.size)}. The limit is {config.maxUploadMb} MB.</Note>}
                {progress !== null && (
                  <div className="stack" style={{ gap: 8 }}>
                    <Progress value={progress} label="Upload progress" />
                    <p className="pp-small">Uploading… {Math.round(progress * 100)}%</p>
                  </div>
                )}
                <Result action={upload} />
                <div>
                  <Button icon={<Upload size={18} aria-hidden />} disabled={!file || !event || tooBig || upload.busy} onClick={() => void send()}>
                    {upload.busy ? 'Uploading…' : 'Upload clip'}
                  </Button>
                </div>
              </>
            )}
          </div>
        </Panel>

        {clips.error && <Note tone="danger">{clips.error}</Note>}
        <Result action={withdraw} />
        {clips.data?.length === 0 && (
          <Panel>
            <div className="empty">
              <Film size={28} aria-hidden />
              <h3>No clips yet</h3>
              <p>Clips you upload here or from the phone app appear in this list.</p>
            </div>
          </Panel>
        )}
        <div className="grid">
          {clips.data?.map((clip) => (
            <ClipCard key={clip.id} clip={clip}>
              {clip.state !== 'withdrawn' && clip.state !== 'rejected' && (
                <div>
                  <Button
                    variant="danger"
                    size="small"
                    disabled={withdraw.busy}
                    onClick={() => {
                      if (!window.confirm('Withdraw this clip? It stops being available to Directors, Editors and replays. This cannot be undone here.')) return;
                      void withdraw.run(async () => {
                        await api('POST', `/clips/${clip.id}/withdraw`);
                        await clips.reload();
                      });
                    }}
                  >
                    Withdraw
                  </Button>
                </div>
              )}
            </ClipCard>
          ))}
        </div>
      </div>
    </>
  );
}
