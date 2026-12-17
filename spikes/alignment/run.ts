/**
 * Spike B: can phone clips be placed on the event clock from their audio?
 * Run with `npm run spike:alignment`. Prints a markdown table.
 */

import { align } from './align.ts';
import { program, phoneRecording, rng, SAMPLE_RATE as SR, SPEED_OF_SOUND } from './synth.ts';

const TRIALS = Number(process.env.TRIALS ?? 30);
const UNCERTAINTY_S = 5; // how wrong the phone's own estimate of event time may be
const PROGRAM_S = 300;

const prog = program(1, PROGRAM_S);
const pct = (xs: number[], p: number): number => {
  const s = xs.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
};

interface Trial { errMs: number; driftErr: number; ratio: number; agreement: number; condition: string }
const all: Trial[] = [];

function runCondition(name: string, seconds: number, snrDb: number, directToReverbDb: number, seedBase: number) {
  const r = rng(seedBase);
  const trials: Trial[] = [];
  for (let k = 0; k < TRIALS; k++) {
    const start = Math.floor((UNCERTAINTY_S * 2 + r() * (PROGRAM_S - seconds - UNCERTAINTY_S * 4)) * SR);
    const distanceM = 5 + r() * 40;
    const driftPpm = (r() * 2 - 1) * 60;
    const clip = phoneRecording(prog, { start, seconds, snrDb, distanceM, driftPpm, directToReverbDb, seed: seedBase * 1000 + k });
    const prior = start + Math.floor((r() * 2 - 1) * UNCERTAINTY_S * SR);
    const windowStart = prior - UNCERTAINTY_S * SR;
    const reference = prog.subarray(windowStart, prior + seconds * SR + UNCERTAINTY_S * SR);
    const a = align(reference, clip, SR);
    // The audio the phone heard left the speakers `distance / c` earlier.
    const truth = start - (distanceM / SPEED_OF_SOUND) * SR - windowStart;
    trials.push({
      errMs: (Math.abs(a.offset - truth) / SR) * 1000,
      driftErr: Math.abs(a.driftPpm - driftPpm),
      ratio: a.peakRatio, agreement: a.chunkAgreement, condition: name,
    });
  }
  all.push(...trials);
  const errs = trials.map((t) => t.errMs);
  const within = (ms: number) => `${Math.round((100 * errs.filter((e) => e <= ms).length) / errs.length)}%`;
  console.log(
    `| ${name} | ${pct(errs, 0.5).toFixed(1)} | ${pct(errs, 0.95).toFixed(1)} | ${within(20)} | ${within(100)} | ${pct(trials.map((t) => t.driftErr), 0.5).toFixed(0)} |`,
  );
}

console.log(`Trials per condition: ${TRIALS}. Search window: clip length plus ${UNCERTAINTY_S} s either side.\n`);
console.log('| Condition | Median error (ms) | 95th pct error (ms) | Within 20 ms | Within 100 ms | Median drift error (ppm) |');
console.log('| --- | --- | --- | --- | --- | --- |');
let seed = 10;
for (const seconds of [5, 12, 30]) {
  for (const snr of [10, 0, -6, -12]) runCondition(`${seconds} s clip, music ${snr >= 0 ? '+' : ''}${snr} dB vs crowd`, seconds, snr, 0, seed++);
}
runCondition('12 s clip, 0 dB, boomy room (direct −8 dB)', 12, 0, -8, seed++);
runCondition('12 s clip, −6 dB, boomy room (direct −8 dB)', 12, -6, -8, seed++);

// Which confidence measure separates good results from bad ones?
const bad = all.filter((t) => t.errMs > 100);
console.log(`\nResults outside 100 ms: ${bad.length} of ${all.length}.`);
for (const [label, key, thresholds] of [
  ['chunk agreement', 'agreement', [0.34, 0.5, 0.67]],
  ['peak ratio', 'ratio', [1.2, 1.5, 2]],
] as const) {
  for (const th of thresholds) {
    const accepted = all.filter((t) => t[key] >= th);
    const wrong = accepted.filter((t) => t.errMs > 100).length;
    console.log(`Accept when ${label} >= ${th}: ${Math.round((100 * accepted.length) / all.length)}% accepted automatically, ${wrong} of them outside 100 ms.`);
  }
}
for (const [ag, ra] of [[0.5, 1.2], [0.5, 1.5], [0.67, 1.5]] as const) {
  const acc = all.filter((t) => t.agreement >= ag && t.ratio >= ra);
  const good = all.filter((t) => t.errMs <= 100).length;
  console.log(`Accept when chunk agreement >= ${ag} and peak ratio >= ${ra}: ${Math.round((100 * acc.length) / all.length)}% accepted (${good} of ${all.length} were actually within 100 ms), ${acc.filter((t) => t.errMs > 100).length} accepted wrongly, worst accepted error ${acc.length ? Math.max(...acc.map((t) => t.errMs)).toFixed(1) : '-'} ms.`);
}

// A crew camera that recorded locally for ten minutes on a drifting clock (acceptance test A14).
{
  const seconds = 240;
  const driftPpm = 85;
  const rec = phoneRecording(prog, { start: 20 * SR, seconds, snrDb: 15, distanceM: 3, driftPpm, directToReverbDb: 6, seed: 99 });
  const windowS = 12;
  const estimates: { t: number; offset: number }[] = [];
  for (const at of [0, 110, 220]) {
    const prior = 20 * SR + at * SR + 2 * SR; // prior is two seconds out
    const windowStart = prior - UNCERTAINTY_S * SR;
    const a = align(prog.subarray(windowStart, prior + (windowS + UNCERTAINTY_S) * SR), rec.subarray(at * SR, (at + windowS) * SR), SR);
    estimates.push({ t: at * SR, offset: a.offset + windowStart - at * SR });
  }
  const first = estimates[0]!;
  const last = estimates[estimates.length - 1]!;
  const slopePpm = ((last.offset - first.offset) / (last.t - first.t)) * 1e6;
  const walk = ((seconds * driftPpm * 1e-6) * 1000).toFixed(0);
  console.log(`\nLong recording: ${seconds} s at ${driftPpm} ppm walks ${walk} ms end to end if uncorrected. Estimated drift from three 12 s windows: ${slopePpm.toFixed(1)} ppm.`);
}
