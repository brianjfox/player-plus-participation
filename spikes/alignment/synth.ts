/**
 * Synthetic test audio for the alignment spike. No real recordings are used.
 *
 * `program` is a stand-in for the desk mix: drums that repeat exactly every
 * bar, a bass line that repeats every four bars, and a melody that does not
 * repeat. The repetition matters because it is what makes concert audio
 * ambiguous to align.
 *
 * `phoneRecording` is that mix as a phone in the crowd would capture it:
 * delayed by the distance from the speakers, smeared by the room, buried in
 * crowd noise, high-passed and clipped by the phone, on a clock that drifts.
 */

export const SAMPLE_RATE = 8000;

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function scaleToRms(x: Float32Array, target: number): void {
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i]! * x[i]!;
  const k = target / Math.sqrt(sum / x.length || 1);
  for (let i = 0; i < x.length; i++) x[i] = x[i]! * k;
}

export function program(seed: number, seconds: number): Float32Array {
  const sr = SAMPLE_RATE;
  const n = Math.floor(seconds * sr);
  const out = new Float32Array(n);
  const r = rng(seed);
  const beat = sr / 2; // 120 bpm
  const TAU = Math.PI * 2;

  const bassPattern = Array.from({ length: 16 }, () => Math.floor(r() * 8));
  const noise = rng(seed ^ 0x9e3779b9);

  for (let b = 0; b * beat < n; b++) {
    const at = Math.floor(b * beat);
    // Kick on every beat.
    for (let i = 0; i < sr * 0.25 && at + i < n; i++) {
      const t = i / sr;
      out[at + i]! += 0.9 * Math.sin(TAU * (50 * t + (80 / 30) * (1 - Math.exp(-30 * t)))) * Math.exp(-18 * t);
    }
    // Snare on two and four.
    if (b % 2 === 1) {
      for (let i = 0; i < sr * 0.15 && at + i < n; i++) out[at + i]! += 0.5 * (noise() * 2 - 1) * Math.exp((-25 * i) / sr);
    }
    // Hi-hat on the eighths.
    for (const off of [0, beat / 2]) {
      let prev = 0;
      for (let i = 0; i < sr * 0.04 && at + off + i < n; i++) {
        const w = noise() * 2 - 1;
        out[Math.floor(at + off) + i]! += 0.15 * (w - prev) * Math.exp((-80 * i) / sr);
        prev = w;
      }
    }
    // Bass, one note per beat, repeating every four bars.
    const f = 55 * 2 ** (bassPattern[b % 16]! / 12);
    for (let i = 0; i < beat * 0.9 && at + i < n; i++) {
      const t = i / sr;
      const env = Math.min(1, t * 200) * Math.exp(-2.5 * t);
      out[at + i]! += 0.4 * env * (Math.sin(TAU * f * t) + 0.5 * Math.sin(TAU * 2 * f * t));
    }
  }

  // Melody: never repeats.
  let pos = 0;
  while (pos < n) {
    const len = Math.floor((0.15 + r() * 0.65) * sr);
    if (r() < 0.75) {
      const f = 220 * 2 ** (Math.floor(r() * 24) / 12);
      const amp = 0.1 + r() * 0.3;
      const vib = 4 + r() * 3;
      for (let i = 0; i < len && pos + i < n; i++) {
        const t = i / sr;
        const env = Math.min(1, t * 60) * Math.min(1, (len - i) / (0.03 * sr));
        const ph = TAU * f * t + 0.3 * Math.sin(TAU * vib * t);
        out[pos + i]! += amp * env * (Math.sin(ph) + 0.4 * Math.sin(2 * ph) + 0.2 * Math.sin(3 * ph));
      }
    }
    pos += len;
  }
  scaleToRms(out, 0.2);
  return out;
}

export interface PhoneOptions {
  /** Sample in the program at which the phone starts recording (the true picture time). */
  readonly start: number;
  readonly seconds: number;
  /** Music to crowd-noise ratio at the phone, dB. */
  readonly snrDb: number;
  /** Distance from the nearest speaker, metres. Sound takes about 2.9 ms per metre. */
  readonly distanceM: number;
  /** Phone clock error, parts per million. */
  readonly driftPpm: number;
  /** Direct sound relative to reverberation, dB. Lower is a boomier room. */
  readonly directToReverbDb: number;
  readonly seed: number;
}

export const SPEED_OF_SOUND = 343;

export function phoneRecording(prog: Float32Array, o: PhoneOptions): Float32Array {
  const sr = SAMPLE_RATE;
  const n = Math.floor(o.seconds * sr);
  const r = rng(o.seed);
  const delay = (o.distanceM / SPEED_OF_SOUND) * sr;
  const rate = 1 + o.driftPpm * 1e-6;

  const sample = (p: number): number => {
    if (p < 0 || p >= prog.length - 1) return 0;
    const i = Math.floor(p);
    const frac = p - i;
    return prog[i]! * (1 - frac) + prog[i + 1]! * frac;
  };

  // Room: direct sound plus sparse decaying reflections over half a second.
  const taps = Array.from({ length: 60 }, () => {
    const d = 0.01 + r() * 0.5;
    return { d: d * sr, g: (r() < 0.5 ? -1 : 1) * Math.exp(-6 * d) };
  });
  const tapEnergy = taps.reduce((s, t) => s + t.g * t.g, 0);
  const reverbGain = Math.sqrt(10 ** (-o.directToReverbDb / 10) / tapEnergy);

  const music = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = o.start + i * rate - delay;
    let v = sample(p);
    for (const t of taps) v += reverbGain * t.g * sample(p - t.d);
    music[i] = v;
  }
  scaleToRms(music, 0.2);

  // Crowd: low-passed noise that swells, plus scattered claps.
  const crowd = new Float32Array(n);
  let lp = 0;
  let swell = 0.5;
  for (let i = 0; i < n; i++) {
    if (i % 400 === 0) swell = Math.min(1.5, Math.max(0.2, swell + (r() - 0.5) * 0.3));
    lp += 0.25 * (r() * 2 - 1 - lp);
    crowd[i] = lp * swell;
    if (r() < 0.0008) crowd[i]! += (r() * 2 - 1) * 6;
  }
  scaleToRms(crowd, 0.2 * 10 ** (-o.snrDb / 20));

  // Phone: high-pass around 150 Hz, then automatic gain into soft clipping.
  const out = new Float32Array(n);
  let hpPrev = 0;
  let xPrev = 0;
  const a = 1 / (1 + (2 * Math.PI * 150) / sr);
  for (let i = 0; i < n; i++) {
    const x = music[i]! + crowd[i]!;
    hpPrev = a * (hpPrev + x - xPrev);
    xPrev = x;
    out[i] = Math.tanh(4 * hpPrev);
  }
  return out;
}
