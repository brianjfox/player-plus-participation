import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { iv, total, union, intersect, type Interval } from './intervals.ts';
import { outputDuration, skips, violations } from './editlist.ts';
import { buildReplay, coverage, type Candidate } from './replay.ts';
import { formatEventTime, parseEventTime } from './format.ts';

const S = 1000;

test('A10: a 20-second absence is skipped in strict mode and filled by the fallback in continuous mode', () => {
  const bounds = iv(0, 120 * S);
  const bass: Candidate[] = [{ sourceId: 'cam03', intervals: [iv(0, 50 * S), iv(70 * S, 120 * S)] }];
  const fallback: Candidate = { sourceId: 'program', intervals: [bounds] };

  const strict = buildReplay({ bounds, preferred: bass, mode: 'strict', fallback });
  assert.equal(outputDuration(strict.list), 100 * S);
  assert.deepEqual(skips(strict.list), [{ outputTime: 50 * S, fromEvent: 50 * S, toEvent: 70 * S }]);
  assert.ok(strict.list.every((s) => s.sourceId === 'cam03'));

  const continuous = buildReplay({ bounds, preferred: bass, mode: 'continuous', fallback });
  assert.equal(outputDuration(continuous.list), 120 * S);
  assert.deepEqual(continuous.list[1], { sourceId: 'program', start: 50 * S, end: 70 * S });
  assert.equal(continuous.fallbackMs, 20 * S);
  assert.deepEqual(skips(continuous.list), []);
  assert.deepEqual(continuous.uncovered, []);
});

test('overlapping cameras on one solo count once', () => {
  const bounds = iv(0, 300 * S);
  const solo = iv(100 * S, 220 * S);
  const four: Candidate[] = ['a', 'b', 'c', 'd'].map((sourceId) => ({ sourceId, intervals: [solo] }));
  assert.equal(coverage(bounds, four), 120 * S);
  assert.equal(buildReplay({ bounds, preferred: four, mode: 'strict' }).matchedMs, 120 * S);
});

test('stays on the current camera while it has the shot, and reports gaps the fallback cannot fill', () => {
  const bounds = iv(0, 100 * S);
  const preferred: Candidate[] = [
    { sourceId: 'close', intervals: [iv(20 * S, 40 * S)] },
    { sourceId: 'wide', intervals: [iv(0, 60 * S)] },
  ];
  const plan = buildReplay({ bounds, preferred, mode: 'continuous', fallback: { sourceId: 'program', intervals: [iv(60 * S, 90 * S)] } });
  // 'close' ranks higher, but the picture does not leave 'wide' while 'wide' still has the shot.
  assert.deepEqual(plan.list.map((s) => s.sourceId), ['wide', 'program']);
  assert.deepEqual(plan.uncovered, [iv(90 * S, 100 * S)]);
});

test('when the current camera loses the shot, the best-ranked camera that has it takes over', () => {
  const preferred: Candidate[] = [
    { sourceId: 'close', intervals: [iv(20 * S, 80 * S)] },
    { sourceId: 'wide', intervals: [iv(0, 40 * S), iv(50 * S, 100 * S)] },
  ];
  const plan = buildReplay({ bounds: iv(0, 100 * S), preferred, mode: 'strict' });
  assert.deepEqual(plan.list, [
    { sourceId: 'wide', start: 0, end: 40 * S },
    { sourceId: 'close', start: 40 * S, end: 80 * S },
    { sourceId: 'wide', start: 80 * S, end: 100 * S },
  ]);
});

test('minShotMs avoids cutting to a camera that only has the shot for a moment', () => {
  const bounds = iv(0, 60 * S);
  const preferred: Candidate[] = [
    { sourceId: 'close', intervals: [iv(30 * S, 31 * S)] },
    { sourceId: 'wide', intervals: [iv(30 * S, 60 * S)] },
  ];
  const plan = buildReplay({ bounds, preferred, mode: 'strict', minShotMs: 3 * S });
  assert.deepEqual(plan.list, [{ sourceId: 'wide', start: 30 * S, end: 60 * S }]);
});

test('no match gives an empty plan, so nothing is charged for it', () => {
  const plan = buildReplay({ bounds: iv(0, 10 * S), preferred: [], mode: 'strict' });
  assert.deepEqual(plan.list, []);
  assert.equal(plan.matchedMs, 0);
});

test('event times format as in the mockups', () => {
  assert.equal(formatEventTime(parseEventTime('42:18')), '42:18');
  assert.equal(formatEventTime(parseEventTime('2:04:12')), '2:04:12');
  assert.throws(() => parseEventTime('nope'), RangeError);
});

const arbIntervals = fc
  .array(fc.tuple(fc.integer({ min: 0, max: 3000 }), fc.integer({ min: 0, max: 500 })), { maxLength: 8 })
  .map((xs): Interval[] => xs.map(([s, l]) => iv(s, s + l)));

test('a replay only ever shows footage it was given, in event order, with exact durations', () => {
  fc.assert(
    fc.property(arbIntervals, arbIntervals, arbIntervals, fc.constantFrom('strict' as const, 'continuous' as const), (a, b, fb, mode) => {
      const bounds = iv(200, 2800);
      const preferred: Candidate[] = [{ sourceId: 'a', intervals: a }, { sourceId: 'b', intervals: b }];
      const fallback: Candidate = { sourceId: 'fb', intervals: fb };
      const plan = buildReplay({ bounds, preferred, mode, fallback });

      const given = new Map([['a', intersect(a, [bounds])], ['b', intersect(b, [bounds])], ['fb', intersect(fb, [bounds])]]);
      assert.deepEqual(violations(plan.list, given), []);
      for (let i = 1; i < plan.list.length; i++) assert.ok(plan.list[i]!.start >= plan.list[i - 1]!.end);

      const matched = total(intersect(union(a, b), [bounds]));
      assert.equal(plan.matchedMs, matched);
      if (mode === 'strict') {
        assert.equal(outputDuration(plan.list), matched);
        assert.ok(plan.list.every((s) => s.sourceId !== 'fb'));
      } else {
        assert.equal(outputDuration(plan.list), matched + plan.fallbackMs);
        assert.equal(outputDuration(plan.list) + total(plan.uncovered), bounds.end - bounds.start);
      }
    }),
  );
});
