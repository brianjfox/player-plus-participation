/**
 * Interval arithmetic on the event clock.
 *
 * Every time in the system is an integer number of milliseconds from the start
 * of the event. Intervals are half-open, [start, end), so two clips that touch
 * (one ends at 20 000, the next starts at 20 000) neither overlap nor leave a gap.
 */

export type Ms = number;

export interface Interval {
  readonly start: Ms;
  readonly end: Ms;
}

export function iv(start: Ms, end: Ms): Interval {
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new RangeError(`Interval bounds must be finite: [${start}, ${end})`);
  }
  if (end < start) {
    throw new RangeError(`Interval ends before it starts: [${start}, ${end})`);
  }
  return { start, end };
}

export const duration = (i: Interval): Ms => i.end - i.start;

/** Sorted, non-overlapping, non-touching, no empty intervals. */
export function normalize(list: readonly Interval[]): Interval[] {
  const sorted = list
    .filter((i) => i.end > i.start)
    .slice()
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const out: Interval[] = [];
  for (const cur of sorted) {
    const last = out[out.length - 1];
    if (last && cur.start <= last.end) {
      if (cur.end > last.end) out[out.length - 1] = { start: last.start, end: cur.end };
    } else {
      out.push({ start: cur.start, end: cur.end });
    }
  }
  return out;
}

export function union(...lists: readonly (readonly Interval[])[]): Interval[] {
  return normalize(lists.flat());
}

export function intersect(a: readonly Interval[], b: readonly Interval[]): Interval[] {
  const x = normalize(a);
  const y = normalize(b);
  const out: Interval[] = [];
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    const p = x[i]!;
    const q = y[j]!;
    const start = Math.max(p.start, q.start);
    const end = Math.min(p.end, q.end);
    if (end > start) out.push({ start, end });
    if (p.end < q.end) i++;
    else j++;
  }
  return out;
}

/** Everything in `a` that is not in `b`. */
export function subtract(a: readonly Interval[], b: readonly Interval[]): Interval[] {
  const x = normalize(a);
  const y = normalize(b);
  const out: Interval[] = [];
  let j = 0;
  for (const p of x) {
    let cursor = p.start;
    while (j < y.length && y[j]!.end <= cursor) j++;
    let k = j;
    while (k < y.length && y[k]!.start < p.end) {
      const q = y[k]!;
      if (q.start > cursor) out.push({ start: cursor, end: q.start });
      cursor = Math.max(cursor, q.end);
      k++;
    }
    if (cursor < p.end) out.push({ start: cursor, end: p.end });
  }
  return out;
}

/** Total covered time. Overlapping inputs are counted once. */
export function total(list: readonly Interval[]): Ms {
  return normalize(list).reduce((sum, i) => sum + duration(i), 0);
}

export function containsPoint(list: readonly Interval[], t: Ms): boolean {
  return list.some((i) => t >= i.start && t < i.end);
}

/** True when every instant of `x` lies inside `list`. An empty `x` is covered. */
export function covers(list: readonly Interval[], x: Interval): boolean {
  return subtract([x], list).length === 0;
}

/** The parts of `bounds` that `list` leaves uncovered. */
export function gaps(bounds: Interval, list: readonly Interval[]): Interval[] {
  return subtract([bounds], list);
}

/** The first interval that starts after `t`, for "Jump to next shot". */
export function nextStartAfter(list: readonly Interval[], t: Ms): Interval | undefined {
  return normalize(list).find((i) => i.start > t);
}
