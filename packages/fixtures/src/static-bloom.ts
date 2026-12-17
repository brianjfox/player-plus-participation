/**
 * "Static Bloom at The Arcade", the fictional concert used in the prototype
 * and mockups. Values follow those designs where they give numbers (running
 * time, camera labels, Jamie's bass solo at 42:18, the crowd shots) and are
 * otherwise illustrative.
 */

import { iv, type Interval } from '../../timeline/src/intervals.ts';
import { parseEventTime as t } from '../../timeline/src/format.ts';
import type { EventFacts, Grant, Requester, SourceFacts, Use } from '../../availability/src/resolve.ts';

export const EVENT_MS = t('2:14:00');
const whole = iv(0, EVENT_MS);

export const event: EventFacts = {
  eventId: 'evt_static_bloom',
  bounds: whole,
  state: 'ended',
  enabled: { directorFeeds: true, personalReplay: true, crowdBrowsing: true },
};

/** Replay window from the prototype: access ends 23 Dec at 11:59 pm GMT. */
export const replayWindow = iv(Date.UTC(2026, 11, 16, 22, 30), Date.UTC(2026, 11, 23, 23, 59));
export const duringReplay = Date.UTC(2026, 11, 18, 20, 0);
export const afterReplay = Date.UTC(2026, 11, 24, 9, 0);

export const viewer: Requester = { memberId: 'mem_viewer', replayAccess: [replayWindow], production: false };
export const director: Requester = { memberId: 'mem_maya_chen', replayAccess: [replayWindow], production: true };
export const stranger: Requester = { memberId: 'mem_no_ticket', replayAccess: [], production: false };

const pct = (from: number, to: number): Interval => iv(Math.round((EVENT_MS * from) / 100), Math.round((EVENT_MS * to) / 100));
const cleared = (interval: Interval, uses: readonly Use[], ref: string): Grant => ({
  interval,
  uses,
  basis: 'production_clearance',
  ref,
});
const approved = (interval: Interval, ref: string): Grant => ({
  interval,
  uses: ['live_feed', 'edition', 'replay'],
  basis: 'human_review',
  ref,
});

const STAGE: readonly Use[] = ['live_feed', 'edition', 'replay'];

/** The three moments Camera 4 turns to the audience (prototype Crowd view). */
export const crowdShots: readonly Interval[] = [
  iv(t('04:26'), t('04:26') + 14_000),
  iv(t('2:04:12'), t('2:04:12') + 20_000),
  iv(t('2:09:35'), t('2:09:35') + 16_000),
];

const crew = (sourceId: string, coverage: readonly Interval[]): SourceFacts => ({
  sourceId,
  origin: 'crew',
  aligned: true,
  grants: coverage.map((c, n) => cleared(c, STAGE, `clr_${sourceId}_${n}`)),
  restrictions: [],
});

export const cam01 = crew('cam01_front_of_house', [whole]);
export const cam02 = crew('cam02_pit_left', [pct(0, 15), pct(19, 57), pct(61, 75), pct(80, 100)]);
export const cam03 = crew('cam03_pit_right', [pct(0, 9), pct(13, 50), pct(54, 72), pct(76, 96)]);

/** Camera 4 is one recording. Its crowd shots are cleared only for Crowd view; the rest is a stage angle. */
export const cam04: SourceFacts = {
  sourceId: 'cam04_stage_wing',
  origin: 'crew',
  aligned: true,
  grants: [
    cleared(pct(0, 30), STAGE, 'clr_cam04_0'),
    cleared(pct(36, 66), STAGE, 'clr_cam04_1'),
    cleared(pct(69, 91), STAGE, 'clr_cam04_2'),
    ...crowdShots.map((c, n) => cleared(c, ['crowd'], `clr_cam04_crowd_${n}`)),
  ],
  // The stage angle does not exist while the operator faces the audience.
  restrictions: crowdShots.map((c, n) => ({ interval: c, uses: STAGE, ref: `turn_${n}` })),
};

/** Jamie Ellis's 12-second bass solo, approved and aligned. */
export const jamieBassSolo: SourceFacts = {
  sourceId: 'clip_jamie_bass_solo',
  origin: 'member',
  aligned: true,
  grants: [approved(iv(t('42:18'), t('42:30')), 'rev_bass_solo')],
  restrictions: [],
};

/** "Front row", approved but still aligning (the prototype's "Approved · Aligning"). */
export const frontRowAligning: SourceFacts = {
  sourceId: 'clip_jamie_front_row',
  origin: 'member',
  aligned: false,
  grants: [approved(iv(t('18:04'), t('18:20')), 'rev_front_row')],
  restrictions: [],
};

/**
 * Acceptance test A05: one phone, three consecutive 20-second clips.
 * The first and third are approved; the middle one is still pending.
 */
export const a05Phone: SourceFacts = {
  sourceId: 'cam_phone_a05',
  origin: 'member',
  aligned: true,
  grants: [approved(iv(t('30:00'), t('30:20')), 'rev_a05_1'), approved(iv(t('30:40'), t('31:00')), 'rev_a05_3')],
  restrictions: [],
};

export const sources: readonly SourceFacts[] = [cam01, cam02, cam03, cam04, jamieBassSolo, frontRowAligning, a05Phone];

/** Where the bass player is in shot, per source. Stands in for the performer index until M3. */
export const bassPlayer = [
  { sourceId: jamieBassSolo.sourceId, intervals: [iv(t('42:18'), t('42:30'))] },
  { sourceId: cam03.sourceId, intervals: [pct(0, 9), pct(13, 50), pct(54, 72), pct(76, 96)] },
  { sourceId: cam04.sourceId, intervals: [pct(9, 12), pct(50, 53)] },
] as const;
