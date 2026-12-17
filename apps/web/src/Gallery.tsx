import { ArrowUpFromLine, Bookmark, Check, Radio, Video } from 'lucide-react';
import { resolve } from '@playerplus/availability';
import { staticBloom as sb } from '@playerplus/fixtures';
import { buildReplay, formatEventTime, parseEventTime } from '@playerplus/timeline';
import { clipState } from '@playerplus/ui';
import { Button, ClipStatus, CoverageStrip, EventClocks, Panel, Pill, Progress, SourceLabel } from './components/index.tsx';

const playhead = parseEventTime('42:18');
const replay = resolve(sb.event, sb.sources, { use: 'replay', now: sb.duringReplay, requester: sb.viewer });
const cameras = [
  { source: sb.cam01, name: 'Full stage', origin: 'crew' },
  { source: sb.cam02, name: 'Front row', origin: 'crew' },
  { source: sb.cam03, name: 'Rhythm section', origin: 'crew' },
  { source: sb.cam04, name: 'Stage wing', origin: 'crew' },
  { source: sb.jamieBassSolo, name: 'Bass solo · Jamie Ellis', origin: 'participant' },
  { source: sb.frontRowAligning, name: 'Front row · Jamie Ellis (still aligning)', origin: 'participant' },
] as const;

const allowed = (id: string) => replay.bySource.get(id) ?? [];
const bass = sb.bassPlayer.map((c) => ({ sourceId: c.sourceId, intervals: c.intervals.flatMap((i) => allowed(c.sourceId).filter((a) => a.start < i.end && a.end > i.start).map((a) => ({ start: Math.max(a.start, i.start), end: Math.min(a.end, i.end) }))) }));
const plan = buildReplay({ bounds: sb.event.bounds, preferred: bass, mode: 'continuous', fallback: { sourceId: sb.cam01.sourceId, intervals: allowed(sb.cam01.sourceId) } });
const minutes = (ms: number) => `${Math.round(ms / 60_000)} min`;

const Row = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section style={{ marginBottom: 36 }}>
    <div className="pp-micro" style={{ marginBottom: 14 }}>{title}</div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>{children}</div>
  </section>
);

/** Component gallery. Stands in for the workspaces until M1; every value shown comes from the shared packages. */
export function Gallery() {
  return (
    <main style={{ maxWidth: 1040, margin: '0 auto', padding: '32px 24px 80px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 40, gap: 24, flexWrap: 'wrap' }}>
        <div>
          <h1>Base components</h1>
          <p style={{ marginTop: 6 }}>Static Bloom · The Arcade, London</p>
        </div>
        <EventClocks venueMs={parseEventTime('43:23')} delayMs={90_000} />
      </header>

      <Row title="Buttons">
        <Button icon={<Video size={20} aria-hidden />}>Capture</Button>
        <Button icon={<ArrowUpFromLine size={20} aria-hidden />}>Submit clip</Button>
        <Button variant="secondary">Back to My clips</Button>
        <Button variant="quiet">Discard</Button>
        <Button variant="danger">Withdraw clip</Button>
        <Button size="small" variant="secondary" icon={<Check size={16} aria-hidden />}>Following</Button>
        <Button disabled>Capture</Button>
      </Row>

      <Row title="Source labels">
        <SourceLabel origin="crew" />
        <SourceLabel origin="cameraperson" />
        <SourceLabel origin="participant" />
        <Pill tone="live" icon={<Radio size={14} aria-hidden />}>ON AIR</Pill>
        <Pill icon={<Bookmark size={14} aria-hidden />}>Private</Pill>
      </Row>

      <Row title="Clip states">
        {(Object.keys(clipState) as (keyof typeof clipState)[]).map((s) => <ClipStatus key={s} state={s} />)}
      </Row>

      <Row title="Transfer">
        <div style={{ flex: '1 1 280px' }}><Panel label="Upload waiting"><b style={{ color: 'var(--pp-warn)' }}>Waiting for connection · 62%</b><div style={{ height: 11 }} /><Progress value={0.62} tone="warn" label="Upload progress" /></Panel></div>
        <div style={{ flex: '1 1 280px' }}><Panel label="Uploading"><b style={{ color: 'var(--pp-accent)' }}>Uploading · 84%</b><div style={{ height: 11 }} /><Progress value={0.84} label="Upload progress" /></Panel></div>
        <div style={{ flex: '1 1 280px' }}><Panel label="Received"><b style={{ color: 'var(--pp-good)' }}>Receipt confirmed · 100%</b><div style={{ height: 11 }} /><Progress value={1} tone="good" label="Upload progress" /></Panel></div>
      </Row>

      <section style={{ marginBottom: 36 }}>
        <div className="pp-micro" style={{ marginBottom: 14 }}>Camera coverage in My replay, from the availability resolver</div>
        <Panel label="Camera coverage">
          {cameras.map(({ source, name, origin }) => (
            <div key={source.sourceId} style={{ display: 'grid', gridTemplateColumns: '300px 130px 1fr', gap: 16, alignItems: 'center', padding: '10px 0' }}>
              <b>{name}</b>
              <SourceLabel origin={origin} />
              <CoverageStrip bounds={sb.event.bounds} intervals={allowed(source.sourceId)} playhead={playhead} label={name} />
            </div>
          ))}
          <p className="pp-small" style={{ marginTop: 10 }}>Playhead at {formatEventTime(playhead)}. Stage wing is unavailable while Camera 4 faces the crowd. The clip that is still aligning offers nothing.</p>
        </Panel>
      </section>

      <section>
        <div className="pp-micro" style={{ marginBottom: 14 }}>Bass player · keep the whole concert</div>
        <Panel label="Bass player replay">
          <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', marginBottom: 14 }}>
            <div><div className="pp-small">Bass player</div><h2>{minutes(plan.matchedMs)}</h2></div>
            <div><div className="pp-small">Full stage in gaps</div><h2>{minutes(plan.fallbackMs)}</h2></div>
            <div><div className="pp-small">Camera changes</div><h2>{plan.list.length - 1}</h2></div>
          </div>
          <CoverageStrip bounds={sb.event.bounds} intervals={plan.list.filter((s) => s.sourceId !== sb.cam01.sourceId)} playhead={playhead} label="Bass player coverage" />
        </Panel>
      </section>
    </main>
  );
}
