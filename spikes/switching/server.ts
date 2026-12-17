/**
 * Static server for Spike A with a crude network model: a fixed delay before
 * each response and one shared bandwidth limit across all connections, so that
 * four previews, the main picture and the audio compete for the same link.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = import.meta.dirname;
const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.mp4': 'video/mp4', '.m4s': 'video/iso.segment', '.m3u8': 'application/vnd.apple.mpegurl',
};

export interface Profile { latencyMs: number; kbps: number }
let profile: Profile = { latencyMs: 0, kbps: 0 };
let nextFree = 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Shared token bucket: each chunk books its slot on the one link. */
async function throttle(bytes: number): Promise<void> {
  if (!profile.kbps) return;
  const now = performance.now();
  const start = Math.max(now, nextFree);
  nextFree = start + (bytes * 8) / profile.kbps; // ms, since kbps = bits per ms
  const wait = nextFree - now;
  if (wait > 1) await sleep(wait);
}

export function start(port: number) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/__profile') {
      profile = { latencyMs: Number(url.searchParams.get('lat') ?? 0), kbps: Number(url.searchParams.get('kbps') ?? 0) };
      nextFree = 0;
      res.end('ok');
      return;
    }
    const rel = normalize(url.pathname === '/' ? '/public/index.html' : url.pathname.startsWith('/media/') ? url.pathname : `/public${url.pathname}`);
    if (rel.includes('..')) { res.writeHead(400).end(); return; }
    let body: Buffer;
    try {
      body = await readFile(join(ROOT, rel));
    } catch {
      res.writeHead(404).end();
      return;
    }
    const isMedia = rel.startsWith('/media/');
    if (isMedia && profile.latencyMs) await sleep(profile.latencyMs);
    res.writeHead(200, { 'content-type': TYPES[extname(rel)] ?? 'application/octet-stream', 'content-length': body.length, 'cache-control': 'no-store' });
    if (!isMedia) { res.end(body); return; }
    const CHUNK = 8 * 1024;
    for (let i = 0; i < body.length; i += CHUNK) {
      const part = body.subarray(i, i + CHUNK);
      await throttle(part.length);
      if (res.destroyed) return;
      res.write(part);
    }
    res.end();
  });
  return new Promise<typeof server>((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] === import.meta.filename) {
  const port = Number(process.env.PORT ?? 4173);
  await start(port);
  console.log(`http://127.0.0.1:${port}/?strategy=boundary  (strategies: boundary, seek, standby, previews, reload)`);
}
