import { test } from 'node:test';
import assert from 'node:assert/strict';
import { align } from './align.ts';
import { program, phoneRecording, SAMPLE_RATE as SR, SPEED_OF_SOUND } from './synth.ts';

test('a 12-second phone clip in crowd noise as loud as the music is placed within 20 ms', () => {
  const prog = program(7, 60);
  const start = 25 * SR;
  const distanceM = 20;
  const clip = phoneRecording(prog, { start, seconds: 12, snrDb: 0, distanceM, driftPpm: 30, directToReverbDb: 0, seed: 3 });
  // The phone believes it started two seconds early; search five seconds either side of that.
  const windowStart = start - 2 * SR - 5 * SR;
  const a = align(prog.subarray(windowStart, windowStart + (12 + 10) * SR), clip, SR);
  const truth = start - (distanceM / SPEED_OF_SOUND) * SR - windowStart;
  const errorMs = (Math.abs(a.offset - truth) / SR) * 1000;
  assert.ok(errorMs < 20, `error ${errorMs} ms`);
  assert.ok(a.chunkAgreement >= 0.5 && a.peakRatio >= 1.5, JSON.stringify(a));
  assert.ok(Math.abs(a.driftPpm - 30) < 40, `drift ${a.driftPpm} ppm`);
});

test('audio from a different performance is not accepted', () => {
  const prog = program(7, 60);
  const other = program(8, 60);
  const clip = phoneRecording(other, { start: 20 * SR, seconds: 12, snrDb: 0, distanceM: 20, driftPpm: 0, directToReverbDb: 0, seed: 4 });
  const a = align(prog.subarray(10 * SR, 40 * SR), clip, SR);
  assert.ok(a.chunkAgreement < 0.5 || a.peakRatio < 1.5, JSON.stringify(a));
});
