/**
 * Edit lists.
 *
 * A Director feed, a recorded edition and a private replay are all the same
 * thing: an ordered list of (source, event in, event out). Output time is the
 * running total of segment lengths. Keeping the event times on every segment
 * is what lets a condensed edit map back to the concert, a repeated solo have
 * two output positions, and a withdrawal find every place a shot was used.
 */

import { type Interval, type Ms, normalize, subtract, intersect } from './intervals.ts';

export interface Segment {
  readonly sourceId: string;
  /** Event time of the first frame. */
  readonly start: Ms;
  /** Event time just after the last frame. */
  readonly end: Ms;
}

export type EditList = readonly Segment[];

export interface PlacedSegment extends Segment {
  readonly index: number;
  readonly outStart: Ms;
  readonly outEnd: Ms;
}

export type Availability = ReadonlyMap<string, readonly Interval[]>;

export function place(list: EditList): PlacedSegment[] {
  let cursor = 0;
  return list.map((s, index) => {
    if (s.end <= s.start) throw new RangeError(`Segment ${index} is empty or reversed`);
    const outStart = cursor;
    cursor += s.end - s.start;
    return { ...s, index, outStart, outEnd: cursor };
  });
}

export function outputDuration(list: EditList): Ms {
  return list.reduce((sum, s) => sum + (s.end - s.start), 0);
}

export interface EventPosition {
  readonly index: number;
  readonly sourceId: string;
  readonly eventTime: Ms;
}

/** Where on the event clock is this output position? Undefined past the end. */
export function outputToEvent(list: EditList, outputTime: Ms): EventPosition | undefined {
  if (outputTime < 0) return undefined;
  for (const p of place(list)) {
    if (outputTime < p.outEnd) {
      return { index: p.index, sourceId: p.sourceId, eventTime: p.start + (outputTime - p.outStart) };
    }
  }
  return undefined;
}

export interface OutputPosition {
  readonly index: number;
  readonly sourceId: string;
  readonly outputTime: Ms;
}

/**
 * Every output position that shows this event instant. Empty when the edit
 * omits it (an intermission cut), several when it repeats (a solo shown twice).
 */
export function eventToOutput(list: EditList, eventTime: Ms): OutputPosition[] {
  return place(list)
    .filter((p) => eventTime >= p.start && eventTime < p.end)
    .map((p) => ({ index: p.index, sourceId: p.sourceId, outputTime: p.outStart + (eventTime - p.start) }));
}

export interface NearestPassage extends OutputPosition {
  readonly eventTime: Ms;
  /** False when the edit omits the requested moment and this is the closest passage. */
  readonly exact: boolean;
}

/**
 * Used when a viewer moves between feeds: land on the same event time if the
 * other feed has it, otherwise on the nearest passage, and say which happened.
 */
export function nearestPassage(list: EditList, eventTime: Ms): NearestPassage | undefined {
  const exact = eventToOutput(list, eventTime)[0];
  if (exact) return { ...exact, eventTime, exact: true };
  let best: NearestPassage | undefined;
  let bestDistance = Infinity;
  for (const p of place(list)) {
    const before = eventTime < p.start;
    const distance = before ? p.start - eventTime : eventTime - p.end;
    // Ties go to the passage that comes later in the concert, so we never replay the past.
    if (distance < bestDistance || (distance === bestDistance && before)) {
      bestDistance = distance;
      best = before
        ? { index: p.index, sourceId: p.sourceId, outputTime: p.outStart, eventTime: p.start, exact: false }
        : { index: p.index, sourceId: p.sourceId, outputTime: p.outEnd - 1, eventTime: p.end - 1, exact: false };
    }
  }
  return best;
}

export interface Skip {
  /** Output position at which event time jumps. */
  readonly outputTime: Ms;
  readonly fromEvent: Ms;
  readonly toEvent: Ms;
}

/** Deliberate jumps in event time, so the player can mark them. */
export function skips(list: EditList): Skip[] {
  const placed = place(list);
  const out: Skip[] = [];
  for (let i = 1; i < placed.length; i++) {
    const prev = placed[i - 1]!;
    const cur = placed[i]!;
    if (cur.start !== prev.end) out.push({ outputTime: cur.outStart, fromEvent: prev.end, toEvent: cur.start });
  }
  return out;
}

/** Merge neighbours that continue the same source without a jump. */
export function compact(list: EditList): Segment[] {
  const out: Segment[] = [];
  for (const s of list) {
    const last = out[out.length - 1];
    if (last && last.sourceId === s.sourceId && last.end === s.start) {
      out[out.length - 1] = { sourceId: last.sourceId, start: last.start, end: s.end };
    } else {
      out.push({ sourceId: s.sourceId, start: s.start, end: s.end });
    }
  }
  return out;
}

export interface Violation {
  readonly index: number;
  readonly sourceId: string;
  /** The event interval that is not available. */
  readonly event: Interval;
  /** Where it sits in the output. */
  readonly output: Interval;
}

/**
 * Every part of the edit list that uses footage outside `availability`.
 * Run before publishing, on every playlist build, and after any withdrawal.
 */
export function violations(list: EditList, availability: Availability): Violation[] {
  const out: Violation[] = [];
  for (const p of place(list)) {
    const allowed = availability.get(p.sourceId) ?? [];
    for (const missing of subtract([{ start: p.start, end: p.end }], allowed)) {
      out.push({
        index: p.index,
        sourceId: p.sourceId,
        event: missing,
        output: { start: p.outStart + (missing.start - p.start), end: p.outStart + (missing.end - p.start) },
      });
    }
  }
  return out;
}

/** Output ranges that use `interval` of `sourceId`. For showing a Director what a withdrawal touches. */
export function usesOf(list: EditList, sourceId: string, interval: Interval): Violation[] {
  const out: Violation[] = [];
  for (const p of place(list)) {
    if (p.sourceId !== sourceId) continue;
    for (const hit of intersect([{ start: p.start, end: p.end }], [interval])) {
      out.push({
        index: p.index,
        sourceId,
        event: hit,
        output: { start: p.outStart + (hit.start - p.start), end: p.outStart + (hit.end - p.start) },
      });
    }
  }
  return out;
}

export interface Repair {
  readonly list: Segment[];
  /** Event intervals that were switched to the fallback. */
  readonly replaced: Interval[];
  /** Event intervals that were dropped because the fallback could not cover them. */
  readonly removed: Interval[];
}

/**
 * Make an edit list valid again. Unavailable footage is replaced by the
 * fallback at the same event time where the fallback is itself available,
 * and removed otherwise. Never widens what the list shows.
 */
export function repair(list: EditList, availability: Availability, fallbackId?: string): Repair {
  const fallback = fallbackId === undefined ? [] : (availability.get(fallbackId) ?? []);
  const out: Segment[] = [];
  const replaced: Interval[] = [];
  const removed: Interval[] = [];
  for (const s of list) {
    const whole: Interval = { start: s.start, end: s.end };
    const ok = intersect([whole], availability.get(s.sourceId) ?? []);
    const missing = subtract([whole], ok);
    const viaFallback = fallbackId === undefined ? [] : intersect(missing, fallback);
    const lost = subtract(missing, viaFallback);
    replaced.push(...viaFallback);
    removed.push(...lost);
    const pieces: Segment[] = [
      ...ok.map((i) => ({ sourceId: s.sourceId, start: i.start, end: i.end })),
      ...viaFallback.map((i) => ({ sourceId: fallbackId!, start: i.start, end: i.end })),
    ].sort((a, b) => a.start - b.start);
    out.push(...pieces);
  }
  return { list: compact(out), replaced: normalize(replaced), removed: normalize(removed) };
}
