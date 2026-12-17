import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { containsPoint, covers, gaps, intersect, iv, nextStartAfter, normalize, subtract, total, union, type Interval } from './intervals.ts';

const arbInterval = fc
  .tuple(fc.integer({ min: 0, max: 2000 }), fc.integer({ min: 0, max: 300 }))
  .map(([start, len]): Interval => ({ start, end: start + len }));
const arbList = fc.array(arbInterval, { maxLength: 12 });
const arbPoint = fc.integer({ min: -10, max: 2400 });

test('iv rejects reversed and non-finite bounds', () => {
  assert.throws(() => iv(5, 4), RangeError);
  assert.throws(() => iv(0, Number.NaN), RangeError);
  assert.deepEqual(iv(3, 3), { start: 3, end: 3 });
});

test('normalize merges overlapping and touching intervals and drops empties', () => {
  assert.deepEqual(normalize([iv(10, 20), iv(0, 5), iv(5, 8), iv(15, 30), iv(40, 40)]), [iv(0, 8), iv(10, 30)]);
});

test('touching clips leave no gap; a missing clip leaves exactly its length', () => {
  assert.deepEqual(gaps(iv(0, 60_000), [iv(0, 20_000), iv(20_000, 40_000), iv(40_000, 60_000)]), []);
  assert.deepEqual(gaps(iv(0, 60_000), [iv(0, 20_000), iv(40_000, 60_000)]), [iv(20_000, 40_000)]);
});

test('covers and nextStartAfter', () => {
  const list = [iv(0, 10), iv(20, 30)];
  assert.equal(covers(list, iv(2, 8)), true);
  assert.equal(covers(list, iv(8, 22)), false);
  assert.deepEqual(nextStartAfter(list, 5), iv(20, 30));
  assert.equal(nextStartAfter(list, 20), undefined);
});

test('normalize output is sorted, disjoint and non-touching', () => {
  fc.assert(
    fc.property(arbList, (list) => {
      const n = normalize(list);
      for (let i = 0; i < n.length; i++) {
        assert.ok(n[i]!.end > n[i]!.start);
        if (i > 0) assert.ok(n[i]!.start > n[i - 1]!.end);
      }
    }),
  );
});

test('set operations agree with pointwise membership', () => {
  fc.assert(
    fc.property(arbList, arbList, arbPoint, (a, b, t) => {
      const inA = containsPoint(a, t);
      const inB = containsPoint(b, t);
      assert.equal(containsPoint(union(a, b), t), inA || inB);
      assert.equal(containsPoint(intersect(a, b), t), inA && inB);
      assert.equal(containsPoint(subtract(a, b), t), inA && !inB);
    }),
  );
});

test('total counts overlaps once: |A| + |B| = |A ∪ B| + |A ∩ B|', () => {
  fc.assert(
    fc.property(arbList, arbList, (a, b) => {
      assert.equal(total(a) + total(b), total(union(a, b)) + total(intersect(a, b)));
      assert.equal(total(subtract(a, b)) + total(intersect(a, b)), total(a));
    }),
  );
});
