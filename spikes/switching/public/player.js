// Spike A: five ways to change camera angle while the programme audio keeps playing.
// Each strategy exposes switchTo(angle) and resolves with what was measured.

const SEG = 1; // seconds per segment and per GOP, except the half-second variant
// Chrome's decoder runs about 0.4 s ahead of the picture; a segment replaced inside that window is ignored
// until the next keyframe. Measured in this spike.
const DECODE_AHEAD = 0.5;
const ANGLES = ['a', 'b', 'c', 'd'];
const MAIN_HEIGHT = { a: 720, b: 716, c: 712, d: 708 };
const PREV_HEIGHT = { a: 240, b: 236, c: 232, d: 228 };
const VIDEO_MIME = 'video/mp4; codecs="avc1.4d401f"';
const AUDIO_MIME = 'audio/mp4; codecs="mp4a.40.2"';
const DURATION = 120;

const params = new URLSearchParams(location.search);
const STRATEGY = params.get('strategy') ?? 'boundary';
const SWITCHES = Number(params.get('n') ?? 20);
const stage = document.getElementById('stage');
const log = (m) => (document.getElementById('log').textContent += m + '\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const segName = (k) => `seg_${String(k).padStart(3, '0')}.m4s`;

let lastFetchMs = 150;
async function get(url, timed = false) {
  const t = performance.now();
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const buf = await r.arrayBuffer();
  if (timed) lastFetchMs = 0.5 * lastFetchMs + 0.5 * (performance.now() - t);
  return buf;
}

function makeVideo(muted = true) {
  const v = document.createElement('video');
  v.muted = muted;
  v.playsInline = true;
  return v;
}

function openSource(el) {
  const ms = new MediaSource();
  el.src = URL.createObjectURL(ms);
  return new Promise((res) => ms.addEventListener('sourceopen', () => res(ms), { once: true }));
}

/** Keeps one SourceBuffer filled ahead of the clock from one rendition, and can change rendition. */
class Feeder {
  constructor(ms, mime, dir, clock, ahead = 4, seg = SEG) {
    this.sb = ms.addSourceBuffer(mime);
    this.dir = dir; this.clock = clock; this.ahead = ahead; this.seg = seg;
    this.next = 0; this.gen = 0; this.needInit = true; this.stopped = false; this.onAppended = null;
    this.loop();
  }
  append(buf) {
    return new Promise((res, rej) => {
      this.sb.addEventListener('updateend', res, { once: true });
      this.sb.addEventListener('error', rej, { once: true });
      this.sb.appendBuffer(buf);
    });
  }
  /** Start taking segments from `dir`, beginning with segment `from`. Later appends overwrite what was buffered. */
  switchTo(dir, from) { this.dir = dir; this.next = from; this.needInit = true; this.gen++; }
  async loop() {
    while (!this.stopped) {
      if (this.next * this.seg < DURATION && this.next * this.seg < this.clock() + this.ahead) {
        const gen = this.gen, dir = this.dir, k = this.next;
        try {
          const init = this.needInit ? await get(`/media/${dir}/init.mp4`) : null;
          const seg = await get(`/media/${dir}/${segName(k)}`, true);
          if (gen !== this.gen || this.stopped) continue; // superseded while fetching
          if (init) { await this.append(init); this.needInit = false; }
          await this.append(seg);
          if (gen === this.gen) { this.next = k + 1; this.onAppended?.(dir, k); }
        } catch (e) { log('feeder: ' + e.message); await sleep(200); }
      } else await sleep(20);
    }
  }
  stop() { this.stopped = true; }
}

/** Resolves with the display time of the first frame from `height`, or of any frame if height is null. */
function firstFrame(v, height, timeoutMs = 6000) {
  return new Promise((res) => {
    const timer = setTimeout(() => res(null), timeoutMs);
    const tick = (_now, meta) => {
      if (height === null || meta.height === height) { clearTimeout(timer); res(meta); }
      else v.requestVideoFrameCallback(tick);
    };
    v.requestVideoFrameCallback(tick);
  });
}

/** How long the clock element failed to advance in the window after a switch. That is the audible gap. */
function watchClock(el, windowMs = 2500) {
  let stalled = 0, last = performance.now(), lastT = el.currentTime;
  const id = setInterval(() => {
    const now = performance.now(), t = el.currentTime;
    if (t - lastT < 0.001 || t < lastT) stalled += now - last;
    last = now; lastT = t;
  }, 8);
  return new Promise((res) => setTimeout(() => { clearInterval(id); res(stalled < 30 ? 0 : stalled); }, windowMs));
}

/** Holds a muted video on the audio clock by nudging its speed, and seeking if it is far out. */
function slave(v, audio) {
  return setInterval(() => {
    if (v.paused || v.seeking || v.readyState < 3) return;
    const drift = v.currentTime - audio.currentTime;
    if (Math.abs(drift) > 0.4) v.currentTime = audio.currentTime + 0.05;
    else v.playbackRate = Math.abs(drift) < 0.008 ? 1 : Math.min(1.08, Math.max(0.92, 1 - drift * 0.9));
  }, 100);
}

/** Picture-versus-audio error of presented frames on a slaved element, sampled until stopped. */
function sampleSync(v, audio) {
  const errs = []; let on = true;
  const tick = (now, meta) => {
    if (!on) return;
    if (!v.seeking && !audio.paused) errs.push((meta.mediaTime - (audio.currentTime + (meta.expectedDisplayTime - performance.now()) / 1000)) * 1000);
    v.requestVideoFrameCallback(tick);
  };
  v.requestVideoFrameCallback(tick);
  return () => { on = false; return errs; };
}

async function audioElement() {
  const a = document.createElement('audio');
  const ms = await openSource(a);
  new Feeder(ms, AUDIO_MIME, 'audio', () => a.currentTime, 8);
  return a;
}

// ---- 1. One element. Overwrite the buffer ahead; the new angle appears at the next segment boundary. ----
async function boundary(seg = SEG, prefix = 'main') {
  const v = makeVideo(false); stage.append(v);
  const ms = await openSource(v);
  new Feeder(ms, AUDIO_MIME, 'audio', () => v.currentTime, 8);
  const video = new Feeder(ms, VIDEO_MIME, `${prefix}_a`, () => v.currentTime, 4, seg);
  return {
    clock: v, start: () => v.play(),
    async switchTo(angle) {
      const t0 = performance.now(), t = v.currentTime;
      const needed = (lastFetchMs * 1.5) / 1000 + DECODE_AHEAD; // fetch and append before the decoder gets there
      const from = Math.ceil((t + needed) / seg);
      const gap = watchClock(v);
      video.switchTo(`${prefix}_${angle}`, from);
      const meta = await firstFrame(v, MAIN_HEIGHT[angle]);
      return { latencyMs: meta && meta.expectedDisplayTime - t0, audioGapMs: await gap, landedOnBoundary: meta && Math.abs(meta.mediaTime - from * seg) < 0.05, clickAt: t, planned: from * seg, landedAt: meta?.mediaTime, fetchEstimateMs: lastFetchMs };
    },
  };
}

// ---- 2. One element. Replace the current segment and seek in place to force the decoder to restart. ----
async function seek() {
  const v = makeVideo(false); stage.append(v);
  const ms = await openSource(v);
  new Feeder(ms, AUDIO_MIME, 'audio', () => v.currentTime, 8);
  const video = new Feeder(ms, VIDEO_MIME, 'main_a', () => v.currentTime);
  return {
    clock: v, start: () => v.play(),
    async switchTo(angle) {
      const t0 = performance.now(), k = Math.floor(v.currentTime / SEG);
      const gap = watchClock(v);
      const appended = new Promise((res) => (video.onAppended = (_d, seg) => seg >= Math.floor(v.currentTime / SEG) && res()));
      video.switchTo(`main_${angle}`, k);
      await appended; video.onAppended = null;
      v.currentTime = v.currentTime + 0.001;
      const meta = await firstFrame(v, MAIN_HEIGHT[angle]);
      return { latencyMs: meta && meta.expectedDisplayTime - t0, audioGapMs: await gap };
    },
  };
}

// ---- 3. Audio on its own element. Two muted video elements; the idle one loads the new angle, then they swap. ----
async function standby() {
  const audio = await audioElement();
  const els = [makeVideo(), makeVideo()];
  const feeders = [];
  for (const v of els) { stage.append(v); const ms = await openSource(v); feeders.push(new Feeder(ms, VIDEO_MIME, 'main_a', () => audio.currentTime)); slave(v, audio); }
  let active = 0; els[1].style.visibility = 'hidden';
  let stopSync = null;
  return {
    clock: audio,
    start: async () => { await audio.play(); els[0].currentTime = audio.currentTime; await els[0].play(); stopSync = sampleSync(els[0], audio); },
    async switchTo(angle) {
      const t0 = performance.now(), idle = 1 - active, v = els[idle], old = els[active];
      const gap = watchClock(audio);
      const steady = stopSync?.() ?? [];
      const k = Math.floor(audio.currentTime / SEG);
      const ready = new Promise((res) => (feeders[idle].onAppended = () => res()));
      feeders[idle].switchTo(`main_${angle}`, k);
      await ready; feeders[idle].onAppended = null;
      // Aim a little ahead of the audio so the frame is decoded by the time the audio arrives.
      v.currentTime = audio.currentTime + 0.12;
      await new Promise((res) => v.addEventListener('seeked', res, { once: true }));
      while (audio.currentTime < v.currentTime - 0.02) await sleep(4);
      v.play();
      const meta = await firstFrame(v, MAIN_HEIGHT[angle]);
      v.style.visibility = 'visible'; old.style.visibility = 'hidden'; old.pause();
      active = idle;
      const firstErr = meta && (meta.mediaTime - (audio.currentTime + (meta.expectedDisplayTime - performance.now()) / 1000)) * 1000;
      stopSync = sampleSync(v, audio);
      return { latencyMs: meta && meta.expectedDisplayTime - t0, audioGapMs: await gap, firstFrameSyncMs: firstErr, steadySync: steady };
    },
  };
}

// ---- 4. Audio on its own element. All four angles play as small previews; a switch shows the preview at once,
//         and the full-quality picture follows at the next segment boundary. ----
async function previews() {
  const audio = await audioElement();
  const main = makeVideo(); stage.append(main);
  const mainFeeder = new Feeder(await openSource(main), VIDEO_MIME, 'main_a', () => audio.currentTime);
  slave(main, audio);
  const prev = {};
  for (const a of ANGLES) {
    const v = makeVideo(); document.getElementById('previews').append(v);
    new Feeder(await openSource(v), VIDEO_MIME, `prev_${a}`, () => audio.currentTime);
    slave(v, audio); prev[a] = v;
  }
  // The enlarged preview is drawn over the main picture until the full-quality angle arrives.
  const cover = document.createElement('canvas'); cover.width = 960; cover.height = 540;
  cover.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;visibility:hidden';
  stage.append(cover);
  const ctx = cover.getContext('2d');
  let covering = null, stopSync = null;
  const paint = () => { if (covering) { ctx.drawImage(prev[covering], 0, 0, 960, 540); requestAnimationFrame(paint); } };
  return {
    clock: audio,
    start: async () => {
      await audio.play();
      for (const v of [main, ...Object.values(prev)]) { v.currentTime = audio.currentTime; await v.play(); }
      stopSync = sampleSync(main, audio);
    },
    async switchTo(angle) {
      const t0 = performance.now();
      const gap = watchClock(audio);
      const steady = stopSync?.() ?? [];
      const previewSync = (prev[angle].currentTime - audio.currentTime) * 1000;
      // Show the already-playing preview on the next animation frame.
      covering = angle; ctx.drawImage(prev[angle], 0, 0, 960, 540); cover.style.visibility = 'visible';
      const shown = await new Promise((res) => requestAnimationFrame((ts) => { paint(); res(ts); }));
      const t = audio.currentTime;
      mainFeeder.switchTo(`main_${angle}`, Math.ceil((t + (lastFetchMs * 1.5) / 1000 + DECODE_AHEAD) / SEG));
      const meta = await firstFrame(main, MAIN_HEIGHT[angle]);
      covering = null; cover.style.visibility = 'hidden';
      stopSync = sampleSync(main, audio);
      return { latencyMs: shown - t0, fullQualityMs: meta && meta.expectedDisplayTime - t0, audioGapMs: await gap, firstFrameSyncMs: previewSync, steadySync: steady };
    },
  };
}

// ---- 5. Baseline: throw the player away and load the new angle at the same position. ----
async function reload() {
  const v = makeVideo(false); stage.append(v);
  let feeders = [];
  const load = async (angle, t) => {
    feeders.forEach((f) => f.stop());
    const ms = await openSource(v);
    const k = Math.max(0, Math.floor(t / SEG));
    const audio = new Feeder(ms, AUDIO_MIME, 'audio', () => v.currentTime, 8); audio.next = Math.max(0, k - 1);
    const video = new Feeder(ms, VIDEO_MIME, `main_${angle}`, () => v.currentTime); video.next = k;
    feeders = [audio, video];
    if (t > 0) { v.currentTime = t; }
  };
  await load('a', 0);
  return {
    clock: v, start: () => v.play(),
    async switchTo(angle) {
      const t0 = performance.now(), t = v.currentTime;
      const done = firstFrame(v, MAIN_HEIGHT[angle]);
      await load(angle, t);
      v.play().catch(() => {});
      const meta = await done;
      // Audio is silent from the click until the new player presents; measured directly.
      return { latencyMs: meta && meta.expectedDisplayTime - t0, audioGapMs: meta && meta.expectedDisplayTime - t0 };
    },
  };
}

const strategies = { boundary, boundary05: () => boundary(0.5, 'main05'), seek, standby, previews, reload };

async function main() {
  let seed = Number(params.get('seed') ?? 1);
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const player = await strategies[STRATEGY]();
  await sleep(1500);
  await player.start();
  await sleep(3000);
  const results = [];
  let angle = 'a';
  for (let i = 0; i < SWITCHES; i++) {
    await sleep(2600 + rand() * 1000); // random phase relative to segment boundaries
    const others = ANGLES.filter((x) => x !== angle);
    angle = others[Math.floor(rand() * others.length)];
    const r = await player.switchTo(angle);
    results.push({ angle, at: player.clock.currentTime, ...r });
    log(`${i + 1}. to ${angle}: ${r.latencyMs?.toFixed(0)} ms, audio gap ${r.audioGapMs?.toFixed(0)} ms`);
  }
  window.__results = results;
}

main().catch((e) => { log('ERROR ' + e.stack); window.__error = String(e.stack ?? e); });
