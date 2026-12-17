import { useState } from 'react';
import { MonitorPlay } from 'lucide-react';
import { api, type Clip, type EventInfo } from '../api.ts';
import { Panel } from '../components/index.tsx';
import { Note, useLoad } from '../ui.tsx';
import { ClipCard } from './Clips.tsx';

/** Approved footage, by event. The first place a contributor's clip is seen by other members. */
export function Watch() {
  const events = useLoad(() => api<{ events: EventInfo[] }>('GET', '/events').then((r) => r.events));
  const [eventId, setEventId] = useState('');
  const chosen = eventId || events.data?.[0]?.id || '';
  const clips = useLoad(() => (chosen ? api<{ clips: Clip[] }>('GET', `/clips?scope=approved&eventId=${encodeURIComponent(chosen)}`).then((r) => r.clips) : Promise.resolve([])), [chosen]);
  return (
    <>
      <div className="head">
        <div>
          <h1>Watch</h1>
          <p>Approved clips from members and camerapeople.</p>
        </div>
        {events.data && events.data.length > 1 && (
          <label className="field" style={{ minWidth: 260 }}>
            <span>Event</span>
            <select className="input" value={chosen} onChange={(e) => setEventId(e.target.value)}>
              {events.data.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {(events.error || clips.error) && <Note tone="danger">{events.error || clips.error}</Note>}
      {clips.data?.length === 0 && (
        <Panel>
          <div className="empty">
            <MonitorPlay size={28} aria-hidden />
            <h3>Nothing approved yet</h3>
            <p>Clips appear here once a Reviewer approves them.</p>
          </div>
        </Panel>
      )}
      <div className="grid">
        {clips.data?.map((clip) => (
          <ClipCard key={clip.id} clip={clip}>
            <p className="pp-small">Filmed by {clip.mine ? 'you' : clip.owner.name}</p>
          </ClipCard>
        ))}
      </div>
    </>
  );
}
