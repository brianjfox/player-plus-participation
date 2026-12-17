/**
 * Aligning a clip to reference audio on the event clock.
 *
 * The clip is cut into chunks. Each chunk is cross-correlated against the
 * whole search window with its spectrum partly whitened (GCC-PHAT with a
 * softened exponent), so that the parts of the music that do not repeat count
 * for as much as the drums. Every chunk then votes for a clip start time; the
 * votes are summed. Chunks are short enough that clock drift does not smear
 * them, and summing votes rather than waveforms tolerates the drift between
 * chunks. A line fitted through each chunk's own peak near the winning time
 * gives the offset at the start of the clip and the drift.
 *
 * An earlier version compared onset envelopes first. It locked onto the wrong
 * bar of the song in most noisy trials, because a drum pattern looks the same
 * every bar. See README.md.
 */

export interface Alignment {
  /** Position of the clip's first sample within the reference, in samples. */
  readonly offset: number;
  /** Estimated clock drift of the clip relative to the reference, ppm. */
  readonly driftPpm: number;
  /** Winning vote divided by the best vote more than 10 ms away. Near 1 means ambiguous. */
  readonly peakRatio: number;
  /** Share of chunks whose own peak lies within 5 ms of the fitted line. */
  readonly chunkAgreement: number;
}

export interface AlignOptions {
  /** Chunk length in seconds. */
  readonly chunkSeconds?: number;
  /** Whitening exponent: 0 is plain correlation, 1 is full PHAT. */
  readonly whitening?: number;
}

const twiddles = new Map<number, { cos: Float64Array; sin: Float64Array; rev: Uint32Array }>();

function tables(n: number) {
  let t = twiddles.get(n);
  if (!t) {
    const cos = new Float64Array(n / 2);
    const sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      cos[i] = Math.cos((2 * Math.PI * i) / n);
      sin[i] = Math.sin((2 * Math.PI * i) / n);
    }
    const rev = new Uint32Array(n);
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >>> b) & 1) << (bits - 1 - b);
      rev[i] = r >>> 0;
    }
    t = { cos, sin, rev };
    twiddles.set(n, t);
  }
  return t;
}

/** In-place radix-2 FFT. `inverse` leaves the result unscaled. */
function fft(re: Float64Array, im: Float64Array, inverse: boolean): void {
  const n = re.length;
  const { cos, sin, rev } = tables(n);
  for (let i = 0; i < n; i++) {
    const j = rev[i]!;
    if (j > i) {
      const tr = re[i]!; re[i] = re[j]!; re[j] = tr;
      const ti = im[i]!; im[i] = im[j]!; im[j] = ti;
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * step]!;
        const wi = inverse ? sin[k * step]! : -sin[k * step]!;
        const a = start + k;
        const b = a + half;
        const xr = re[b]! * wr - im[b]! * wi;
        const xi = re[b]! * wi + im[b]! * wr;
        re[b] = re[a]! - xr; im[b] = im[a]! - xi;
        re[a] = re[a]! + xr; im[a] = im[a]! + xi;
      }
    }
  }
}

const median = (xs: number[]): number => {
  const s = xs.slice().sort((p, q) => p - q);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

export function align(reference: Float32Array, clip: Float32Array, sampleRate: number, options: AlignOptions = {}): Alignment {
  if (clip.length > reference.length) throw new RangeError('Clip is longer than the search window');
  const chunk = Math.min(clip.length, Math.floor((options.chunkSeconds ?? 3) * sampleRate));
  const whitening = options.whitening ?? 0.8;
  const offsets = reference.length - clip.length + 1;

  let n = 1;
  while (n < reference.length + chunk) n <<= 1;
  const refRe = new Float64Array(n);
  const refIm = new Float64Array(n);
  refRe.set(reference);
  fft(refRe, refIm, false);

  const votes = new Float64Array(offsets);
  const perChunk: { start: number; cc: Float64Array }[] = [];
  const re = new Float64Array(n);
  const im = new Float64Array(n);

  for (let start = 0; start + chunk <= clip.length; start += chunk) {
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < chunk; i++) re[i] = clip[start + i]!;
    fft(re, im, false);
    // Cross-spectrum, reference times conjugate of chunk, partly whitened.
    for (let k = 0; k < n; k++) {
      const xr = refRe[k]! * re[k]! + refIm[k]! * im[k]!;
      const xi = refIm[k]! * re[k]! - refRe[k]! * im[k]!;
      const w = 1 / (Math.hypot(xr, xi) ** whitening + 1e-12);
      re[k] = xr * w;
      im[k] = xi * w;
    }
    fft(re, im, true);
    // re[lag] is now the match of this chunk at reference position `lag`.
    // The clip would then start at lag - start.
    const cc = new Float64Array(offsets);
    let peak = 1e-12;
    for (let o = 0; o < offsets; o++) {
      const v = re[o + start]!;
      cc[o] = v;
      if (v > peak) peak = v;
    }
    perChunk.push({ start, cc });
    // Vote with the positive part, normalized per chunk and blurred by 1 ms either side for drift.
    const blur = Math.round(0.001 * sampleRate);
    let acc = 0;
    for (let o = -blur; o < offsets + blur; o++) {
      const add = o + blur < offsets ? Math.max(0, cc[o + blur]!) : 0;
      const drop = o - blur - 1 >= 0 ? Math.max(0, cc[o - blur - 1]!) : 0;
      acc += add - drop;
      if (o >= 0 && o < offsets) votes[o] = votes[o]! + acc / peak;
    }
  }

  let best = 0;
  for (let o = 1; o < offsets; o++) if (votes[o]! > votes[best]!) best = o;
  const guard = Math.round(0.01 * sampleRate);
  let rival = 1e-12;
  for (let o = 0; o < offsets; o++) if (Math.abs(o - best) > guard && votes[o]! > rival) rival = votes[o]!;
  const peakRatio = votes[best]! / rival;

  // Fine: each chunk's own peak within 5 ms of the winner, then a robust line through them.
  const reach = Math.round(0.005 * sampleRate);
  const points = perChunk.map(({ start, cc }) => {
    let top = Math.max(0, best - reach);
    for (let o = top; o <= Math.min(offsets - 1, best + reach); o++) if (cc[o]! > cc[top]!) top = o;
    // Is that also this chunk's best match anywhere? If not, the chunk does not really support the winner.
    let global = 0;
    for (let o = 1; o < offsets; o++) if (cc[o]! > cc[global]!) global = o;
    return { t: start + chunk / 2, lag: top, supports: Math.abs(global - best) <= reach };
  });
  const supporting = points.filter((p) => p.supports);
  const fit = supporting.length >= 2 ? supporting : points;
  const slopes: number[] = [];
  for (let i = 0; i < fit.length; i++) {
    for (let j = i + 1; j < fit.length; j++) slopes.push((fit[j]!.lag - fit[i]!.lag) / (fit[j]!.t - fit[i]!.t));
  }
  const slope = slopes.length ? median(slopes) : 0;
  const offset = median(fit.map((p) => p.lag - slope * p.t));

  return { offset, driftPpm: slope * 1e6, peakRatio, chunkAgreement: supporting.length / points.length };
}
