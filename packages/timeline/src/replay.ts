/**
 * Building a personal replay from a choice of camera or performer.
 *
 * The caller passes intervals that have already been through the availability
 * resolver. This module only decides which permitted source to show when.
 */

import { type Interval, type Ms, intersect, subtract, total, union } from './intervals.ts';
import { type Segment, compact } from './editlist.ts';

export interface Candidate {
  readonly sourceId: string;
  readonly intervals: readonly Interval[];
}

export interface ReplayRequest {
  /** The part of the event to build, usually the whole concert. */
  readonly bounds: Interval;
  /**
   * Sources that show what the viewer asked for, best first. One entry for a
   * chosen camera; several when following a performer across cameras.
   */
  readonly preferred: readonly Candidate[];
  /**
   * `strict`: play only matching passages and skip the rest ("Bass player only").
   * `continuous`: fill gaps with the fallback ("Keep the whole concert").
   */
  readonly mode: 'strict' | 'continuous';
  readonly fallback?: Candidate;
  /**
   * A source is not cut to for less than this unless nothing else matches.
   * Stops the picture flickering between cameras on tiny overlaps.
   */
  readonly minShotMs?: Ms;
}

export interface ReplayPlan {
  readonly list: Segment[];
  /** Time showing what was asked for. Overlapping cameras count once. */
  readonly matchedMs: Ms;
  /** Time filled by the fallback. */
  readonly fallbackMs: Ms;
  /** In continuous mode, gaps that not even the fallback could cover. Must be shown before the viewer commits. */
  readonly uncovered: Interval[];
  /** The gaps in what was asked for, before any fallback. */
  readonly gaps: Interval[];
}

export function buildReplay(req: ReplayRequest): ReplayPlan {
  const bounds = [req.bounds];
  const preferred = req.preferred.map((c) => ({ sourceId: c.sourceId, intervals: intersect(c.intervals, bounds) }));
  const matched = union(...preferred.map((c) => c.intervals));
  const gapList = subtract(bounds, matched);

  // Cut points: wherever any preferred source starts or stops.
  const cuts = new Set<Ms>([req.bounds.start, req.bounds.end]);
  for (const c of preferred) for (const i of c.intervals) (cuts.add(i.start), cuts.add(i.end));
  const points = [...cuts].sort((a, b) => a - b);

  const minShot = req.minShotMs ?? 0;
  const segments: Segment[] = [];
  let current: string | undefined;
  for (let k = 0; k + 1 < points.length; k++) {
    const piece: Interval = { start: points[k]!, end: points[k + 1]! };
    const covering = preferred.filter((c) => c.intervals.some((i) => i.start <= piece.start && i.end >= piece.end));
    if (covering.length === 0) {
      current = undefined;
      continue;
    }
    // Stay on the current camera while it still has the shot.
    let pick = covering.find((c) => c.sourceId === current);
    if (!pick) {
      // Otherwise take the best-ranked source that can hold the shot long enough.
      pick =
        covering.find((c) => {
          const run = c.intervals.find((i) => i.start <= piece.start && i.end >= piece.end)!;
          return run.end - piece.start >= minShot;
        }) ?? covering[0]!;
    }
    current = pick.sourceId;
    segments.push({ sourceId: pick.sourceId, start: piece.start, end: piece.end });
  }

  let fallbackMs = 0;
  let uncovered: Interval[] = [];
  if (req.mode === 'continuous') {
    const fb = req.fallback ? intersect(req.fallback.intervals, gapList) : [];
    uncovered = subtract(gapList, fb);
    fallbackMs = total(fb);
    for (const i of fb) segments.push({ sourceId: req.fallback!.sourceId, start: i.start, end: i.end });
    segments.sort((a, b) => a.start - b.start);
  }

  return { list: compact(segments), matchedMs: total(matched), fallbackMs, uncovered, gaps: gapList };
}

/** How much of `bounds` shows the subject on at least one source. */
export function coverage(bounds: Interval, candidates: readonly Candidate[]): Ms {
  return total(intersect(union(...candidates.map((c) => c.intervals)), [bounds]));
}
