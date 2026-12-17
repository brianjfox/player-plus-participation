import type { Ms } from './intervals.ts';

/** `42:18` under an hour, `2:04:12` above. Matches the mockups. */
export function formatEventTime(ms: Ms): string {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
}

/** Parses `42:18` or `2:04:12` to milliseconds. */
export function parseEventTime(text: string): Ms {
  const parts = text.split(':').map((p) => Number(p));
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !Number.isInteger(p) || p < 0)) {
    throw new RangeError(`Not an event time: ${text}`);
  }
  const [h, m, s] = parts.length === 3 ? parts : [0, ...parts];
  return ((h! * 60 + m!) * 60 + s!) * 1000;
}
