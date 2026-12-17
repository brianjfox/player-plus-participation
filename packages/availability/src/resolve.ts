/**
 * The availability resolver.
 *
 * One question, asked everywhere: which intervals of which sources may be used
 * for this purpose, by this person, right now? The Director queue, thumbnails,
 * previews, transitions, playlists, coverage strips and saved cuts all go
 * through here. Nothing else decides whether footage can be shown.
 *
 * It is a pure function of facts loaded by the caller, so it can be tested
 * exhaustively and run identically in the API and the playlist service.
 */

import { type Interval, intersect, normalize, subtract } from '../../timeline/src/intervals.ts';

/** What the footage is about to be used for. Previews and thumbnails use the purpose they serve. */
export type Use =
  /** A Director's delayed live output. */
  | 'live_feed'
  /** A Director's recorded edition. */
  | 'edition'
  /** A viewer's own camera or performer choice after the event. */
  | 'replay'
  /** Browsing audience shots in Crowd view. */
  | 'crowd';

export const ALL_USES: readonly Use[] = ['live_feed', 'edition', 'replay', 'crowd'];

/** Permission to use part of a source. Member footage gets these from human review, crew footage from production clearance. */
export interface Grant {
  readonly interval: Interval;
  readonly uses: readonly Use[];
  readonly basis: 'human_review' | 'production_clearance';
  /** The review decision or clearance record this came from. */
  readonly ref: string;
}

/** A withdrawal or restriction. Always wins over a grant. */
export interface Restriction {
  readonly interval: Interval;
  readonly uses: readonly Use[] | 'all';
  readonly ref: string;
}

export interface SourceFacts {
  readonly sourceId: string;
  readonly origin: 'crew' | 'member';
  /** Timing verified against the event clock. Unverified footage stays out of synchronized playback. */
  readonly aligned: boolean;
  readonly grants: readonly Grant[];
  readonly restrictions: readonly Restriction[];
}

export interface EventFacts {
  readonly eventId: string;
  /** The whole event on its own clock. */
  readonly bounds: Interval;
  readonly state: 'scheduled' | 'live' | 'ended';
  /** Operator switches from the PRD's event configuration. */
  readonly enabled: {
    readonly directorFeeds: boolean;
    readonly personalReplay: boolean;
    readonly crowdBrowsing: boolean;
  };
}

export interface Requester {
  readonly memberId: string;
  /** Wall-clock windows (epoch ms) in which this member's ticket lets them watch replays. */
  readonly replayAccess: readonly Interval[];
  /** Assigned to this event as Director or Editor. */
  readonly production: boolean;
}

export interface Request {
  readonly use: Use;
  /** Wall-clock time of the request, epoch ms. */
  readonly now: number;
  readonly requester: Requester;
}

export type DenyReason =
  | 'feature_disabled'
  | 'event_not_ended'
  | 'no_replay_access'
  | 'not_assigned_to_production';

export interface Resolution {
  readonly allowed: boolean;
  readonly reason?: DenyReason;
  /** Usable event intervals per source. Empty when not allowed. Sources with nothing usable are omitted. */
  readonly bySource: ReadonlyMap<string, readonly Interval[]>;
}

/** May this person make this kind of request at all? */
export function gate(event: EventFacts, req: Request): DenyReason | undefined {
  switch (req.use) {
    case 'live_feed':
    case 'edition':
      if (!event.enabled.directorFeeds) return 'feature_disabled';
      if (!req.requester.production) return 'not_assigned_to_production';
      return undefined;
    case 'replay':
    case 'crowd':
      if (req.use === 'replay' ? !event.enabled.personalReplay : !event.enabled.crowdBrowsing) return 'feature_disabled';
      if (event.state !== 'ended') return 'event_not_ended';
      if (!req.requester.replayAccess.some((w) => req.now >= w.start && req.now < w.end)) return 'no_replay_access';
      return undefined;
  }
}

/** What a single source offers for a use, regardless of who is asking. */
export function sourceIntervals(source: SourceFacts, use: Use, bounds: Interval): Interval[] {
  if (!source.aligned) return [];
  const requiredBasis = source.origin === 'member' ? 'human_review' : 'production_clearance';
  const granted = normalize(
    source.grants.filter((g) => g.basis === requiredBasis && g.uses.includes(use)).map((g) => g.interval),
  );
  const restricted = source.restrictions
    .filter((r) => r.uses === 'all' || r.uses.includes(use))
    .map((r) => r.interval);
  return intersect(subtract(granted, restricted), [bounds]);
}

export function resolve(event: EventFacts, sources: readonly SourceFacts[], req: Request): Resolution {
  const reason = gate(event, req);
  if (reason) return { allowed: false, reason, bySource: new Map() };
  const bySource = new Map<string, readonly Interval[]>();
  for (const s of sources) {
    const intervals = sourceIntervals(s, req.use, event.bounds);
    if (intervals.length > 0) bySource.set(s.sourceId, intervals);
  }
  return { allowed: true, bySource };
}

/**
 * Availability for delivering a published feed to a viewer. The viewer's own
 * access is checked by the caller; this answers only whether each referenced
 * interval is still cleared for that kind of output.
 */
export function deliverable(event: EventFacts, sources: readonly SourceFacts[], use: 'live_feed' | 'edition') {
  const bySource = new Map<string, readonly Interval[]>();
  for (const s of sources) {
    const intervals = sourceIntervals(s, use, event.bounds);
    if (intervals.length > 0) bySource.set(s.sourceId, intervals);
  }
  return bySource;
}
