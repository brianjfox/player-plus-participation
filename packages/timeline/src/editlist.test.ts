import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { iv, type Interval } from './intervals.ts';
import {
  compact, eventToOutput, nearestPassage, outputDuration, outputToEvent, place, repair, skips, usesOf, violations,
  type Segment,
} from './editlist.ts';

const MIN = 60_000;

test('removing a five-minute intermission moves event minute 50 to replay minute 45 (PRD example)', () => {
  const edition: Segment[] = [
    { sourceId: 'program', start: 0, end: 40 * MIN },
    { sourceId: 'program', start: 45 * MIN, end: 90 * MIN },
  ];
  assert.deepEqual(eventToOutput(edition, 50 * MIN), [{ index: 1, sourceId: 'program', outputTime: 45 * MIN }]);
  assert.deepEqual(outputToEvent(edition, 45 * MIN), { index: 1, sourceId: 'program', eventTime: 50 * MIN });
  assert.deepEqual(eventToOutput(edition, 42 * MIN), []);
  assert.deepEqual(skips(edition), [{ outputTime: 40 * MIN, fromEvent: 40 * MIN, toEvent: 45 * MIN }]);
});

test('a repeated solo has two replay positions for one event interval (PRD example)', () => {
  const edition: Segment[] = [
    { sourceId: 'cam01', start: 0, end: 10 * MIN },
    { sourceId: 'cam03', start: 8 * MIN, end: 10 * MIN },
  ];
  const hits = eventToOutput(edition, 9 * MIN);
  assert.deepEqual(hits.map((h) => [h.sourceId, h.outputTime]), [['cam01', 9 * MIN], ['cam03', 11 * MIN]]);
  assert.equal(outputDuration(edition), 12 * MIN);
});

test('moving to a feed that omits the moment lands on the nearest passage and says so', () => {
  const feed: Segment[] = [
    { sourceId: 'a', start: 0, end: 10_000 },
    { sourceId: 'a', start: 30_000, end: 40_000 },
  ];
  assert.equal(nearestPassage(feed, 5_000)?.exact, true);
  assert.deepEqual(nearestPassage(feed, 28_000), { index: 1, sourceId: 'a', outputTime: 10_000, eventTime: 30_000, exact: false });
  assert.equal(nearestPassage(feed, 12_000)?.eventTime, 9_999);
  assert.equal(nearestPassage([], 0), undefined);
});

test('violations report unavailable footage at its output position', () => {
  const list: Segment[] = [
    { sourceId: 'cam01', start: 0, end: 10_000 },
    { sourceId: 'phone', start: 10_000, end: 70_000 },
  ];
  const availability = new Map<string, Interval[]>([
    ['cam01', [iv(0, 100_000)]],
    ['phone', [iv(10_000, 30_000), iv(50_000, 70_000)]],
  ]);
  assert.deepEqual(violations(list, availability), [
    { index: 1, sourceId: 'phone', event: iv(30_000, 50_000), output: iv(30_000, 50_000) },
  ]);
  assert.deepEqual(violations(list, new Map()).map((v) => v.sourceId), ['cam01', 'phone']);
});

test('repair swaps a withdrawn shot for the fallback at the same event time, or removes it', () => {
  const list: Segment[] = [
    { sourceId: 'cam03', start: 0, end: 20_000 },
    { sourceId: 'phone', start: 20_000, end: 32_000 },
    { sourceId: 'cam03', start: 32_000, end: 50_000 },
  ];
  const withFallback = new Map<string, Interval[]>([['cam03', [iv(0, 50_000)]], ['cam01', [iv(0, 26_000)]]]);
  assert.deepEqual(usesOf(list, 'phone', iv(0, 60_000)).map((u) => u.output), [iv(20_000, 32_000)]);
  const fixed = repair(list, withFallback, 'cam01');
  assert.deepEqual(fixed.list, [
    { sourceId: 'cam03', start: 0, end: 20_000 },
    { sourceId: 'cam01', start: 20_000, end: 26_000 },
    { sourceId: 'cam03', start: 32_000, end: 50_000 },
  ]);
  assert.deepEqual(fixed.replaced, [iv(20_000, 26_000)]);
  assert.deepEqual(fixed.removed, [iv(26_000, 32_000)]);
  assert.deepEqual(violations(fixed.list, withFallback), []);
});

test('place rejects empty segments', () => {
  assert.throws(() => place([{ sourceId: 'a', start: 5, end: 5 }]), RangeError);
});

const arbSegment = fc
  .tuple(fc.constantFrom('a', 'b', 'c'), fc.integer({ min: 0, max: 5000 }), fc.integer({ min: 1, max: 400 }))
  .map(([sourceId, start, len]): Segment => ({ sourceId, start, end: start + len }));
const arbEdit = fc.array(arbSegment, { minLength: 1, maxLength: 10 });
const arbAvailability = fc
  .record({
    a: fc.array(fc.tuple(fc.integer({ min: 0, max: 5000 }), fc.integer({ min: 0, max: 900 })), { maxLength: 6 }),
    b: fc.array(fc.tuple(fc.integer({ min: 0, max: 5000 }), fc.integer({ min: 0, max: 900 })), { maxLength: 6 }),
    c: fc.array(fc.tuple(fc.integer({ min: 0, max: 5000 }), fc.integer({ min: 0, max: 900 })), { maxLength: 6 }),
  })
  .map((r) => new Map(Object.entries(r).map(([k, v]) => [k, v.map(([s, l]) => iv(s, s + l))])));

test('output and event positions round-trip', () => {
  fc.assert(
    fc.property(arbEdit, fc.nat(), (list, n) => {
      const pos = n % outputDuration(list);
      const at = outputToEvent(list, pos)!;
      assert.ok(eventToOutput(list, at.eventTime).some((o) => o.outputTime === pos && o.index === at.index));
      assert.equal(outputToEvent(list, outputDuration(list)), undefined);
    }),
  );
});

test('compact preserves what is shown at every output position', () => {
  fc.assert(
    fc.property(arbEdit, fc.nat(), (list, n) => {
      const merged = compact(list);
      assert.equal(outputDuration(merged), outputDuration(list));
      const pos = n % outputDuration(list);
      const a = outputToEvent(list, pos)!;
      const b = outputToEvent(merged, pos)!;
      assert.deepEqual([a.sourceId, a.eventTime], [b.sourceId, b.eventTime]);
    }),
  );
});

test('a repaired list never contains unavailable footage and never grows', () => {
  fc.assert(
    fc.property(arbEdit, arbAvailability, fc.constantFrom('a', 'b', undefined), (list, availability, fallback) => {
      const fixed = repair(list, availability, fallback);
      assert.deepEqual(violations(fixed.list, availability), []);
      assert.ok(outputDuration(fixed.list) <= outputDuration(list));
      const lost = fixed.removed.reduce((s, i) => s + (i.end - i.start), 0);
      assert.ok(outputDuration(fixed.list) >= outputDuration(list) - violations(list, availability).reduce((s, v) => s + (v.event.end - v.event.start), 0));
      assert.ok(lost >= 0);
    }),
  );
});
