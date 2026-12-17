import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { BadgeCheck, Timer, UserRound, Video } from 'lucide-react';
import { type Interval, type Ms, formatEventTime, normalize } from '@playerplus/timeline';
import { clipState } from '@playerplus/ui';

type Tone = 'accent' | 'good' | 'warn' | 'danger' | 'info' | 'muted' | 'live';

export function Button({
  variant = 'primary',
  size = 'regular',
  icon,
  children,
  ...rest
}: { variant?: 'primary' | 'secondary' | 'quiet' | 'danger'; size?: 'regular' | 'small'; icon?: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="pp-btn" data-variant={variant} data-size={size} {...rest}>
      {icon}
      {children}
    </button>
  );
}

export function Pill({ tone = 'accent', icon, children }: { tone?: Tone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className="pp-pill" data-tone={tone}>
      {icon}
      {children}
    </span>
  );
}

export function Panel({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <section className="pp-panel" aria-label={label}>
      {children}
    </section>
  );
}

export function Progress({ value, label, tone = 'accent' }: { value: number; label: string; tone?: 'accent' | 'good' | 'warn' }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div className="pp-progress" data-tone={tone} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Where footage came from. Always text plus icon, never color alone. */
export function SourceLabel({ origin }: { origin: 'crew' | 'cameraperson' | 'participant' }) {
  if (origin === 'crew') return <Pill tone="info" icon={<Video size={14} aria-hidden />}>Player+ crew</Pill>;
  if (origin === 'cameraperson') return <Pill tone="good" icon={<BadgeCheck size={14} aria-hidden />}>Cameraperson</Pill>;
  return <Pill tone="muted" icon={<UserRound size={14} aria-hidden />}>Participant</Pill>;
}

export function ClipStatus({ state }: { state: keyof typeof clipState }) {
  const { label, tone } = clipState[state];
  return <Pill tone={tone}>{label}</Pill>;
}

/**
 * The intervals a camera is available for, across the whole event, with the
 * playhead. Screen readers get the covered time in words.
 */
export function CoverageStrip({ bounds, intervals, playhead, label }: { bounds: Interval; intervals: readonly Interval[]; playhead?: Ms; label: string }) {
  const span = bounds.end - bounds.start;
  const merged = normalize(intervals);
  const covered = merged.reduce((sum, i) => sum + (i.end - i.start), 0);
  const pos = (t: Ms) => `${((t - bounds.start) / span) * 100}%`;
  return (
    <div className="pp-strip" role="img" aria-label={`${label}: ${covered < 60_000 ? `${Math.round(covered / 1000)} seconds` : `${Math.round(covered / 60_000)} minutes`} of ${Math.round(span / 60_000)} minutes available, in ${merged.length} ${merged.length === 1 ? 'section' : 'sections'}`}>
      {merged.map((i) => (
        <span key={i.start} style={{ left: pos(i.start), width: `${((i.end - i.start) / span) * 100}%`, minWidth: 2 }} />
      ))}
      {playhead !== undefined && <i style={{ left: pos(playhead) }} />}
    </div>
  );
}

/** Venue clock, delay and outgoing programme position, as on the Reviewer and Director mockups. */
export function EventClocks({ venueMs, delayMs }: { venueMs: Ms; delayMs: Ms }) {
  return (
    <dl className="pp-clocks">
      <div>
        <dt>Venue</dt>
        <dd className="pp-mono">{formatEventTime(venueMs)}</dd>
      </div>
      <Pill icon={<Timer size={15} aria-hidden />}>Delayed live · {Math.round(delayMs / 1000)}s</Pill>
      <div>
        <dt>Program</dt>
        <dd className="pp-mono">{formatEventTime(venueMs - delayMs)}</dd>
      </div>
    </dl>
  );
}
