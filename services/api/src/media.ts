/** Probing and transcoding with FFmpeg. Every function degrades to "unknown" when FFmpeg is not installed. */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const run = (cmd: string, args: string[], timeoutMs = 300_000): Promise<string> =>
  new Promise((resolve, reject) => execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 }, (e, stdout, stderr) => (e ? reject(new Error(stderr.slice(-400) || e.message)) : resolve(stdout))));

let available: boolean | undefined;
export async function ffmpegAvailable(): Promise<boolean> {
  available ??= await run('ffprobe', ['-version'], 5000).then(() => true, () => false);
  return available;
}

export interface Probe { durationMs: number; width: number; height: number }

/** Undefined when the file has no decodable video stream. */
export async function probe(path: string): Promise<Probe | undefined> {
  try {
    const out = JSON.parse(await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,duration:stream_side_data=rotation:format=duration', '-of', 'json', path], 30_000));
    const stream = out.streams?.[0];
    if (!stream?.width) return undefined;
    const seconds = Number(stream.duration ?? out.format?.duration);
    const rotated = Math.abs(Number(stream.side_data_list?.[0]?.rotation ?? 0)) % 180 === 90;
    return { durationMs: Number.isFinite(seconds) ? Math.round(seconds * 1000) : 0, width: rotated ? stream.height : stream.width, height: rotated ? stream.width : stream.height };
  } catch {
    return undefined;
  }
}

export async function makeThumbnail(src: string, dest: string, atSeconds: number): Promise<void> {
  await run('ffmpeg', ['-v', 'error', '-y', '-ss', String(atSeconds), '-i', src, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', dest], 60_000);
}

/** H.264 and AAC in MP4, at most 720 lines: plays in every browser, whatever the phone recorded. */
export async function makeProxy(src: string, dest: string): Promise<void> {
  await run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vf', "scale=-2:'min(720,ih)'", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', dest]);
}

/** `count` JPEG frames spread evenly through the clip, 768 pixels on the long side. */
export async function sampleFrames(src: string, durationMs: number, count: number): Promise<Buffer[]> {
  const dir = await mkdtemp(join(tmpdir(), 'pp-frames-'));
  try {
    const seconds = Math.max(durationMs / 1000, 0.1);
    for (let i = 0; i < count; i++) {
      const at = (seconds * (i + 0.5)) / count;
      await run('ffmpeg', ['-v', 'error', '-y', '-ss', at.toFixed(2), '-i', src, '-frames:v', '1', '-vf', "scale='if(gt(iw,ih),768,-2)':'if(gt(iw,ih),-2,768)'", '-q:v', '5', join(dir, `${i}.jpg`)], 60_000).catch(() => {});
    }
    const files = (await readdir(dir)).sort();
    return Promise.all(files.map((f) => readFile(join(dir, f))));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
