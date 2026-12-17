import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { containsPoint, iv, total, type Interval } from '../../timeline/src/intervals.ts';
import { repair, violations, usesOf, type Segment } from '../../timeline/src/editlist.ts';
import { buildReplay } from '../../timeline/src/replay.ts';
import { parseEventTime as t } from '../../timeline/src/format.ts';
import * as sb from '../../fixtures/src/static-bloom.ts';
import { ALL_USES, deliverable, resolve, sourceIntervals, type Grant, type Restriction, type SourceFacts, type Use } from './resolve.ts';

const asViewer = (use: Use, now = sb.duringReplay) => resolve(sb.event, sb.sources, { use, now, requester: sb.viewer });
const asDirector = (use: Use) => resolve(sb.event, sb.sources, { use, now: sb.duringReplay, requester: sb.director });

test('A05: the unreviewed clip between two approved ones is available to nobody', () => {
  const pending = iv(t('30:20'), t('30:40'));
  for (const res of [asViewer('replay'), asDirector('edition'), asDirector('live_feed')]) {
    assert.deepEqual(res.bySource.get(sb.a05Phone.sourceId), [iv(t('30:00'), t('30:20')), iv(t('30:40'), t('31:00'))]);
  }
  // A cut or dissolve that runs across the gap is caught.
  const acrossGap: Segment[] = [{ sourceId: sb.a05Phone.sourceId, start: t('30:10'), end: t('30:50') }];
  assert.deepEqual(violations(acrossGap, asDirector('edition').bySource).map((v) => v.event), [pending]);
  // Choosing that camera in replay plays both cleared intervals and nothing between.
  const plan = buildReplay({
    bounds: iv(t('29:00'), t('32:00')),
    preferred: [{ sourceId: sb.a05Phone.sourceId, intervals: asViewer('replay').bySource.get(sb.a05Phone.sourceId)! }],
    mode: 'strict',
  });
  assert.equal(plan.list.length, 2);
  assert.ok(!plan.list.some((s) => s.start < pending.end && s.end > pending.start));
});

test('approved footage is selectable in replay whether or not a Director used it', () => {
  assert.deepEqual(asViewer('replay').bySource.get(sb.jamieBassSolo.sourceId), [iv(t('42:18'), t('42:30'))]);
});

test('approved but unaligned footage stays out of every use', () => {
  for (const use of ALL_USES) assert.deepEqual(sourceIntervals(sb.frontRowAligning, use, sb.event.bounds), []);
});

test('A15: crowd browsing lists only cleared crowd intervals, and they are not stage angles', () => {
  const crowd = asViewer('crowd');
  assert.deepEqual([...crowd.bySource.keys()], [sb.cam04.sourceId]);
  assert.deepEqual(crowd.bySource.get(sb.cam04.sourceId), [...sb.crowdShots].sort((a, b) => a.start - b.start));
  const stage = asViewer('replay').bySource.get(sb.cam04.sourceId)!;
  for (const shot of sb.crowdShots) assert.equal(containsPoint(stage, shot.start), false);
});

test('A16: with no cleared crowd shots, or after one is withdrawn, nothing of it remains', () => {
  const withdrawn: SourceFacts = {
    ...sb.cam04,
    restrictions: [...sb.cam04.restrictions, { interval: sb.crowdShots[1]!, uses: 'all', ref: 'wd_1' }],
  };
  const res = resolve(sb.event, [withdrawn], { use: 'crowd', now: sb.duringReplay, requester: sb.viewer });
  assert.equal(res.bySource.get(sb.cam04.sourceId)!.length, 2);
  assert.equal(containsPoint(res.bySource.get(sb.cam04.sourceId)!, sb.crowdShots[1]!.start), false);

  const none = resolve(sb.event, [sb.cam01, sb.cam02], { use: 'crowd', now: sb.duringReplay, requester: sb.viewer });
  assert.equal(none.allowed, true);
  assert.equal(none.bySource.size, 0);
});

test('A12: a withdrawal is found in a published edit and a saved replay, and both repair to the fallback', () => {
  const edition: Segment[] = [
    { sourceId: sb.cam03.sourceId, start: t('42:00'), end: t('42:18') },
    { sourceId: sb.jamieBassSolo.sourceId, start: t('42:18'), end: t('42:30') },
    { sourceId: sb.cam01.sourceId, start: t('42:30'), end: t('43:00') },
  ];
  const savedReplay: Segment[] = [{ sourceId: sb.jamieBassSolo.sourceId, start: t('42:20'), end: t('42:28') }];
  assert.deepEqual(violations(edition, deliverable(sb.event, sb.sources, 'edition')), []);

  const withdrawal: Restriction = { interval: iv(t('42:18'), t('42:30')), uses: 'all', ref: 'wd_bass_solo' };
  const after = sb.sources.map((s) => (s.sourceId === sb.jamieBassSolo.sourceId ? { ...s, restrictions: [withdrawal] } : s));

  assert.deepEqual(usesOf(edition, sb.jamieBassSolo.sourceId, withdrawal.interval).map((u) => u.index), [1]);
  const editionNow = deliverable(sb.event, after, 'edition');
  assert.equal(violations(edition, editionNow).length, 1);
  const fixed = repair(edition, editionNow, sb.cam01.sourceId);
  assert.deepEqual(fixed.list[1], { sourceId: sb.cam01.sourceId, start: t('42:18'), end: t('43:00') });
  assert.deepEqual(fixed.removed, []);

  const replayNow = resolve(sb.event, after, { use: 'replay', now: sb.duringReplay, requester: sb.viewer }).bySource;
  assert.equal(replayNow.has(sb.jamieBassSolo.sourceId), false);
  assert.equal(violations(savedReplay, replayNow).length, 1);
  // The official program is not an edit list of member sources, so nothing here touches it.
});

test('access: replay needs an ended event, an open window and a ticket; directing needs an assignment', () => {
  assert.equal(asViewer('replay').allowed, true);
  assert.equal(asViewer('replay', sb.afterReplay).reason, 'no_replay_access');
  assert.equal(resolve(sb.event, sb.sources, { use: 'replay', now: sb.duringReplay, requester: sb.stranger }).reason, 'no_replay_access');
  assert.equal(resolve({ ...sb.event, state: 'live' }, sb.sources, { use: 'replay', now: sb.duringReplay, requester: sb.viewer }).reason, 'event_not_ended');
  assert.equal(asViewer('edition').reason, 'not_assigned_to_production');
  assert.equal(asDirector('live_feed').allowed, true);
  const off = { ...sb.event, enabled: { ...sb.event.enabled, crowdBrowsing: false } };
  assert.equal(resolve(off, sb.sources, { use: 'crowd', now: sb.duringReplay, requester: sb.viewer }).reason, 'feature_disabled');
  assert.equal(asViewer('replay', sb.afterReplay).bySource.size, 0);
});

test('"Replay only" and "Director use only" clearances are kept apart', () => {
  const src: SourceFacts = {
    sourceId: 'cam_x', origin: 'crew', aligned: true, restrictions: [],
    grants: [
      { interval: iv(0, 10_000), uses: ['replay'], basis: 'production_clearance', ref: 'c1' },
      { interval: iv(10_000, 20_000), uses: ['live_feed', 'edition'], basis: 'production_clearance', ref: 'c2' },
    ],
  };
  assert.deepEqual(sourceIntervals(src, 'replay', sb.event.bounds), [iv(0, 10_000)]);
  assert.deepEqual(sourceIntervals(src, 'edition', sb.event.bounds), [iv(10_000, 20_000)]);
});

test('member footage cannot be cleared by production, and crew footage cannot be cleared by a Reviewer', () => {
  const g = (basis: Grant['basis']): Grant => ({ interval: iv(0, 10_000), uses: ALL_USES, basis, ref: 'x' });
  const member: SourceFacts = { sourceId: 'm', origin: 'member', aligned: true, restrictions: [], grants: [g('production_clearance')] };
  const crew: SourceFacts = { sourceId: 'c', origin: 'crew', aligned: true, restrictions: [], grants: [g('human_review')] };
  for (const use of ALL_USES) {
    assert.deepEqual(sourceIntervals(member, use, sb.event.bounds), []);
    assert.deepEqual(sourceIntervals(crew, use, sb.event.bounds), []);
  }
});

// --- The leak property: whatever the facts, nothing ungranted or restricted comes out. ---

const arbUses = fc.subarray([...ALL_USES], { minLength: 1 });
const arbSpan = fc.tuple(fc.integer({ min: 0, max: 4000 }), fc.integer({ min: 0, max: 800 })).map(([s, l]): Interval => iv(s, s + l));
const arbSource: fc.Arbitrary<SourceFacts> = fc.record({
  sourceId: fc.constantFrom('s1', 's2', 's3'),
  origin: fc.constantFrom('crew' as const, 'member' as const),
  aligned: fc.boolean(),
  grants: fc.array(
    fc.record({ interval: arbSpan, uses: arbUses, basis: fc.constantFrom('human_review' as const, 'production_clearance' as const), ref: fc.constant('g') }),
    { maxLength: 6 },
  ),
  restrictions: fc.array(
    fc.record({ interval: arbSpan, uses: fc.oneof(fc.constant('all' as const), arbUses), ref: fc.constant('r') }),
    { maxLength: 4 },
  ),
});

test('no instant is ever available without a matching grant, or with a matching restriction', () => {
  const bounds = iv(500, 4200);
  fc.assert(
    fc.property(arbSource, fc.constantFrom(...ALL_USES), fc.integer({ min: 0, max: 4800 }), (source, use, instant) => {
      const out = sourceIntervals(source, use, bounds);
      if (!containsPoint(out, instant)) return;
      const basis = source.origin === 'member' ? 'human_review' : 'production_clearance';
      assert.ok(source.aligned);
      assert.ok(instant >= bounds.start && instant < bounds.end);
      assert.ok(source.grants.some((g) => g.basis === basis && g.uses.includes(use) && containsPoint([g.interval], instant)));
      assert.ok(!source.restrictions.some((r) => (r.uses === 'all' || r.uses.includes(use)) && containsPoint([r.interval], instant)));
    }),
    { numRuns: 2000 },
  );
});

test('adding a restriction never makes more footage available', () => {
  fc.assert(
    fc.property(arbSource, arbSpan, fc.constantFrom(...ALL_USES), (source, span, use) => {
      const before = total(sourceIntervals(source, use, iv(0, 5000)));
      const restricted = { ...source, restrictions: [...source.restrictions, { interval: span, uses: 'all' as const, ref: 'new' }] };
      const after = sourceIntervals(restricted, use, iv(0, 5000));
      assert.ok(total(after) <= before);
      // An empty span restricts nothing, so there is nothing to have removed.
      if (span.end > span.start) assert.equal(total(after.filter((i) => i.start < span.end && i.end > span.start)), 0);
    }),
  );
});
