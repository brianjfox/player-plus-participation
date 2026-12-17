/** The HTTP API. `createApp` wires everything to one data directory, so tests can run against a temporary one. */
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { z } from 'zod';
import { SecretBox, newId } from './crypto.ts';
import { audit, openDb, type Db } from './db.ts';
import { clientFor, InferenceError, type ClientFactory } from './inference/index.ts';
import { Mailer, MailNotConfigured } from './mail.ts';
import { ffmpegAvailable, makeProxy, makeThumbnail, probe, sampleFrames } from './media.ts';
import { ProviderSchema, Settings, SettingsError, SmtpSchema } from './settings.ts';
import { FsPartStore, SqliteRowStore, SUBMISSION_ID } from './upload/stores.ts';
import { UploadError, Uploads, type ReviewPath, type Submission } from './upload/submissions.ts';
import { BADGES, MIN_PASSWORD, SESSION_MS, Users, type User } from './users.ts';

export interface AppOptions {
  dataDir: string;
  /** Built web app to serve at `/`, if present. */
  webDir?: string;
  clientFactory?: ClientFactory;
  partSize?: number;
  log?: (line: string) => void;
}

class HttpError extends Error {
  readonly status: 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 502;
  readonly code: string;
  constructor(status: HttpError['status'], code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const UPLOAD_STATUS: Partial<Record<UploadError['code'], HttpError['status']>> = {
  not_found: 404, not_owner: 403, no_cameraperson_badge: 403, too_large: 413, id_reused_for_different_clip: 409, cancelled: 409, already_received: 409, incomplete: 409,
};

type Env = { Variables: { user: User; viaCookie: boolean } };
const COOKIE = 'pp_session';
const password = z.string().min(MIN_PASSWORD, `Use at least ${MIN_PASSWORD} characters`).max(200);
const email = z.email().max(254);

interface ClipRow {
  id: string; user_id: string; event_id: string; title: string; state: string; source_label: string; review_path: string; size_bytes: number; sha256: string;
  duration_ms: number | null; width: number | null; height: number | null; captured_at: number | null; original_path: string; proxy_path: string | null; thumb_path: string | null;
  processing: string; analysis: string | null; reviewed_by: string | null; reviewed_at: number | null; review_reason: string | null; created_at: number;
  owner_name?: string; event_name?: string;
}

export function createApp(options: AppOptions) {
  const dataDir = resolve(options.dataDir);
  const log = options.log ?? (() => {});
  const db: Db = openDb(dataDir);
  const settings = new Settings(db, new SecretBox(dataDir));
  const users = new Users(db);
  const mailer = new Mailer(settings);
  const makeClient = options.clientFactory ?? clientFor;
  const parts = new FsPartStore(join(dataDir, 'uploads'));
  const clipDir = (id: string) => join(dataDir, 'clips', id);

  // ---- Clip processing: one at a time, after receipt. Never blocks the upload response. ----
  let queue: Promise<void> = Promise.resolve();
  const processClip = async (id: string) => {
    const clip = db.prepare('SELECT * FROM clips WHERE id = ?').get(id) as unknown as ClipRow | undefined;
    if (!clip) return;
    const set = (sql: string, ...args: (string | number | null)[]) => db.prepare(`UPDATE clips SET ${sql} WHERE id = ?`).run(...args, id);
    try {
      if (!(await ffmpegAvailable())) return void set("processing = 'skipped'");
      const dir = clipDir(id);
      const seconds = (clip.duration_ms ?? 0) / 1000;
      await makeThumbnail(clip.original_path, join(dir, 'thumb.jpg'), Math.min(1, seconds / 2)).then(() => set('thumb_path = ?', join(dir, 'thumb.jpg')), () => {});
      await makeProxy(clip.original_path, join(dir, 'proxy.mp4'));
      set("proxy_path = ?, processing = 'done'", join(dir, 'proxy.mp4'));
    } catch (e) {
      log(`processing ${id} failed: ${e instanceof Error ? e.message : e}`);
      set("processing = 'failed'");
    }
    // Advisory screening, if an administrator has turned it on.
    const task = settings.inference.tasks.clipScreening;
    const provider = settings.inference.providers.find((p) => p.id === task.providerId && p.enabled);
    if (!task.enabled || !provider || !(await ffmpegAvailable())) return;
    try {
      const frames = await sampleFrames(clip.original_path, clip.duration_ms ?? 0, task.frames);
      if (!frames.length) throw new InferenceError('No frames could be read');
      const result = await makeClient(provider).screenClip(task.model, frames.map((jpeg) => ({ jpeg })));
      set('analysis = ?', JSON.stringify({ ok: true, provider: provider.name, model: task.model, frames: frames.length, at: Date.now(), result }));
    } catch (e) {
      set('analysis = ?', JSON.stringify({ ok: false, provider: provider.name, model: task.model, at: Date.now(), error: e instanceof Error ? e.message : String(e) }));
    }
  };
  const enqueue = (id: string) => (queue = queue.then(() => processClip(id)).catch((e) => log(String(e))));

  const uploads = new Uploads({
    parts,
    rows: new SqliteRowStore(db),
    partSize: options.partSize ?? 4 * 1024 * 1024,
    maxBytes: () => settings.general.maxUploadMb * 1024 * 1024,
    allowUnscreened: () => !settings.general.requireDeviceCheck,
    hasActiveCamerapersonBadge: async (memberId) => users.byId(memberId)?.badges.includes('cameraperson') ?? false,
    onVerified: async (s: Submission) => {
      const meta = pending.get(s.submissionId) ?? { title: '', capturedAt: null, ext: '.mp4' };
      const dir = clipDir(s.submissionId);
      const original = join(dir, `original${meta.ext}`);
      await parts.assemble(s.submissionId, s.partCount, original);
      let info: Awaited<ReturnType<typeof probe>>;
      if (await ffmpegAvailable()) {
        info = await probe(original);
        const tooLong = info && info.durationMs > settings.general.maxClipSeconds * 1000 + 1500;
        if (!info || tooLong) {
          await rm(dir, { recursive: true, force: true });
          throw new UploadError('not_playable', tooLong ? `longer than ${settings.general.maxClipSeconds} seconds` : 'no video could be read from the file');
        }
      }
      db.prepare(
        `INSERT OR IGNORE INTO clips (id, user_id, event_id, title, state, source_label, review_path, size_bytes, sha256, duration_ms, width, height, captured_at, original_path, created_at)
         VALUES (?, ?, ?, ?, 'awaiting_review', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(s.submissionId, s.memberId, s.eventId, meta.title, s.sourceLabel, JSON.stringify(s.path), s.sizeBytes, s.sha256!, info?.durationMs ?? null, info?.width ?? null, info?.height ?? null, meta.capturedAt, original, Date.now());
      await parts.deleteAll(s.submissionId);
      pending.delete(s.submissionId);
      enqueue(s.submissionId);
    },
  });
  /** Details given at creation that belong to the clip, kept until receipt. Rebuilt from the request on retry. */
  const pending = new Map<string, { title: string; capturedAt: number | null; ext: string }>();

  // ---- Helpers ----
  const publicUser = (u: User) => ({ id: u.id, email: u.email, name: u.name, role: u.role, badges: u.badges, disabled: u.disabled, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt });
  const canReview = (u: User) => u.role === 'admin' || u.badges.includes('reviewer');
  const clipJson = (r: ClipRow, viewer: User) => ({
    id: r.id, eventId: r.event_id, eventName: r.event_name ?? null, title: r.title, state: r.state, sourceLabel: r.source_label,
    reviewPath: (JSON.parse(r.review_path) as ReviewPath).kind, sizeBytes: r.size_bytes, durationMs: r.duration_ms, width: r.width, height: r.height,
    capturedAt: r.captured_at, createdAt: r.created_at, processing: r.processing, hasThumb: !!r.thumb_path,
    owner: { id: r.user_id, name: r.owner_name ?? '' }, mine: r.user_id === viewer.id,
    reviewReason: r.review_reason, reviewedAt: r.reviewed_at,
    // Screening notes are for the people who decide, not for the contributor.
    analysis: canReview(viewer) && r.analysis ? JSON.parse(r.analysis) : null,
  });
  const CLIP_SELECT = 'SELECT c.*, u.name AS owner_name, e.name AS event_name FROM clips c JOIN users u ON u.id = c.user_id JOIN events e ON e.id = c.event_id';
  const clipFor = (id: string, viewer: User): ClipRow => {
    const r = db.prepare(`${CLIP_SELECT} WHERE c.id = ?`).get(id) as unknown as ClipRow | undefined;
    const visible = r && (r.user_id === viewer.id || canReview(viewer) || r.state === 'approved');
    if (!r || !visible) throw new HttpError(404, 'not_found', 'Clip not found');
    return r;
  };
  const eventJson = (e: Record<string, unknown>) => ({ id: e.id, name: e.name, venue: e.venue, startsAt: e.starts_at, endsAt: e.ends_at, captureOpen: e.capture_open === 1, terms: e.terms });
  const body = async <T>(c: Context, schema: z.ZodType<T>): Promise<T> => schema.parse(await c.req.json().catch(() => ({})));

  const attempts = new Map<string, { n: number; until: number }>();
  const throttle = (key: string) => {
    const a = attempts.get(key);
    if (a && a.until > Date.now() && a.n >= 10) throw new HttpError(429, 'too_many_attempts', 'Too many attempts. Try again in a few minutes.');
    if (!a || a.until <= Date.now()) attempts.set(key, { n: 1, until: Date.now() + 15 * 60_000 });
    else a.n++;
  };

  const app = new Hono<Env>();

  app.onError((e, c) => {
    if (e instanceof HttpError) return c.json({ error: { code: e.code, message: e.message } }, e.status);
    if (e instanceof z.ZodError) return c.json({ error: { code: 'invalid', message: e.issues[0]?.message ?? 'Invalid request', field: e.issues[0]?.path.join('.') } }, 400);
    if (e instanceof SettingsError) return c.json({ error: { code: 'invalid', message: e.message } }, 400);
    if (e instanceof UploadError) return c.json({ error: { code: e.code, message: e.message } }, UPLOAD_STATUS[e.code] ?? 422);
    log(`error ${c.req.method} ${c.req.path}: ${e instanceof Error ? e.stack : e}`);
    return c.json({ error: { code: 'internal', message: 'Something went wrong' } }, 500);
  });

  const api = new Hono<Env>();

  // Sign-in is by bearer token (phone) or cookie (browser). Cookie requests that change anything must come from our own pages.
  const requireUser = async (c: Context<Env>, next: () => Promise<void>) => {
    const header = c.req.header('authorization');
    const bearer = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    const token = bearer ?? getCookie(c, COOKIE);
    const user = token ? users.bySession(token) : undefined;
    if (!user) throw new HttpError(401, 'signed_out', 'Sign in to continue');
    if (!bearer && !['GET', 'HEAD'].includes(c.req.method)) {
      // Our own pages: the page's host is the host the request was sent to. Compared by host, not scheme,
      // because behind an HTTPS proxy or tunnel the server itself is reached over plain HTTP.
      const origin = c.req.header('origin');
      const sameHost = origin !== undefined && URL.canParse(origin) && new URL(origin).host === (c.req.header('host') ?? new URL(c.req.url).host);
      if (origin && !sameHost && origin !== new URL(settings.general.publicUrl).origin) throw new HttpError(403, 'bad_origin', 'Request refused');
    }
    c.set('user', user);
    c.set('viaCookie', !bearer);
    await next();
  };
  const requireAdmin = async (c: Context<Env>, next: () => Promise<void>) => {
    if (c.get('user').role !== 'admin') throw new HttpError(403, 'forbidden', 'Administrators only');
    await next();
  };

  const signIn = (c: Context<Env>, user: User) => {
    const token = users.startSession(user.id, c.req.header('user-agent'));
    setCookie(c, COOKIE, token, { httpOnly: true, sameSite: 'Lax', path: '/', maxAge: SESSION_MS / 1000, secure: new URL(c.req.url).protocol === 'https:' || c.req.header('x-forwarded-proto') === 'https' });
    return c.json({ token, user: publicUser(user) });
  };

  // ---- Public ----
  api.get('/health', (c) => c.json({ ok: true }));
  api.get('/config', (c) => {
    const g = settings.general;
    return c.json({ siteName: g.siteName, allowRegistration: g.allowRegistration, maxClipSeconds: g.maxClipSeconds, maxUploadMb: g.maxUploadMb, requireDeviceCheck: g.requireDeviceCheck, emailEnabled: mailer.enabled });
  });

  api.post('/auth/register', async (c) => {
    if (!settings.general.allowRegistration) throw new HttpError(403, 'registration_closed', 'Registration is closed');
    const input = await body(c, z.object({ email, name: z.string().trim().min(1).max(80), password }));
    throttle(`register:${input.email.toLowerCase()}`);
    if (users.byEmail(input.email)) throw new HttpError(409, 'email_taken', 'An account with that email already exists');
    const user = await users.create(input);
    audit(db, user.id, 'user.register', user.email);
    return signIn(c, user);
  });

  api.post('/auth/login', async (c) => {
    const input = await body(c, z.object({ email: z.string().max(254), password: z.string().max(200) }));
    throttle(`login:${input.email.toLowerCase()}`);
    const user = await users.authenticate(input.email, input.password);
    if (!user) throw new HttpError(401, 'bad_credentials', 'Email or password is incorrect');
    attempts.delete(`login:${input.email.toLowerCase()}`);
    return signIn(c, user);
  });

  api.post('/auth/forgot', async (c) => {
    const input = await body(c, z.object({ email: z.string().max(254) }));
    throttle(`forgot:${input.email.toLowerCase()}`);
    const user = users.byEmail(input.email);
    if (user && !user.disabled) {
      const link = `${settings.general.publicUrl}/#/reset?token=${users.startReset(user.id)}`;
      if (mailer.enabled) {
        await mailer
          .send({ to: user.email, subject: `Reset your ${settings.general.siteName} password`, text: `Hello ${user.name},\n\nUse this link to choose a new password. It works once and expires in an hour.\n\n${link}\n\nIf you did not ask for this, you can ignore this email.\n` })
          .catch((e) => log(`reset email failed: ${e.message}`));
      } else {
        log(`Email is not configured. Password reset link for ${user.email}: ${link}`);
      }
    }
    // The same answer whether or not the account exists.
    return c.json({ ok: true });
  });

  api.post('/auth/reset', async (c) => {
    const input = await body(c, z.object({ token: z.string().min(10).max(200), password }));
    const user = await users.finishReset(input.token, input.password);
    if (!user) throw new HttpError(400, 'bad_token', 'That link has expired or was already used');
    audit(db, user.id, 'user.password_reset');
    return c.json({ ok: true });
  });

  // ---- Signed in ----
  api.use('*', requireUser);

  api.get('/auth/me', (c) => c.json({ user: publicUser(c.get('user')) }));
  api.post('/auth/logout', (c) => {
    const header = c.req.header('authorization');
    const token = header?.startsWith('Bearer ') ? header.slice(7) : getCookie(c, COOKIE);
    if (token) users.endSession(token);
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ ok: true });
  });
  api.post('/auth/password', async (c) => {
    const input = await body(c, z.object({ current: z.string().max(200), password }));
    const me = c.get('user');
    if (!(await users.checkPassword(me.id, input.current))) throw new HttpError(403, 'bad_credentials', 'Current password is incorrect');
    await users.update(me.id, { password: input.password });
    return signIn(c, me); // every other session was ended; this one continues
  });
  api.patch('/auth/me', async (c) => {
    const input = await body(c, z.object({ name: z.string().trim().min(1).max(80) }));
    return c.json({ user: publicUser((await users.update(c.get('user').id, input))!) });
  });

  api.get('/events', (c) => c.json({ events: (db.prepare('SELECT * FROM events ORDER BY starts_at DESC').all() as Record<string, unknown>[]).map(eventJson) }));

  // ---- Footage upload ----
  const idParam = (c: Context<Env>) => {
    const id = c.req.param('id') ?? '';
    if (!SUBMISSION_ID.test(id)) throw new HttpError(400, 'invalid', 'Bad clip ID');
    return id;
  };
  const uploadJson = (s: Submission) => ({ id: s.submissionId, state: s.state, sizeBytes: s.sizeBytes, partSize: s.partSize, partCount: s.partCount, confirmedParts: s.confirmedParts, confirmedThrough: s.confirmedThrough, sourceLabel: s.sourceLabel });

  /** Start, or resume, an upload. Safe to repeat with the same `id`. */
  api.post('/clips', async (c) => {
    const me = c.get('user');
    const input = await body(
      c,
      z.object({
        id: z.string().regex(SUBMISSION_ID, 'id must be 8 to 64 letters, digits, - or _'),
        eventId: z.string(),
        sizeBytes: z.number().int().positive(),
        sha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
        title: z.string().trim().max(120).default(''),
        capturedAt: z.number().int().nullable().default(null),
        fileName: z.string().max(200).default('clip.mp4'),
        deviceCheck: z.object({ passed: z.boolean(), framesChecked: z.number().int().min(0), checkerVersion: z.string().max(60) }).optional(),
      }),
    );
    const event = db.prepare('SELECT capture_open FROM events WHERE id = ?').get(input.eventId) as { capture_open: number } | undefined;
    if (!event) throw new HttpError(404, 'no_event', 'Event not found');
    if (!event.capture_open) throw new HttpError(403, 'capture_closed', 'This event is not accepting footage');
    const path: ReviewPath = me.badges.includes('cameraperson')
      ? { kind: 'cameraperson' }
      : input.deviceCheck
        ? { kind: 'screened', clipSha256: input.sha256 ?? '', ...input.deviceCheck }
        : { kind: 'unscreened' };
    const ext = ['.mp4', '.mov', '.m4v', '.webm'].find((e) => e === extname(input.fileName).toLowerCase()) ?? '.mp4';
    const s = await uploads.create({ submissionId: input.id, memberId: me.id, eventId: input.eventId, sizeBytes: input.sizeBytes, path, ...(input.sha256 ? { sha256: input.sha256 } : {}) });
    // Only once the upload is known to be this member's.
    pending.set(input.id, { title: input.title, capturedAt: input.capturedAt, ext });
    return c.json({ upload: uploadJson(s) });
  });

  api.get('/clips/:id/upload', async (c) => c.json({ upload: uploadJson(await uploads.status(idParam(c), c.get('user').id)) }));

  /** One part as the raw request body. Safe to repeat. */
  api.put('/clips/:id/parts/:index', async (c) => {
    const id = idParam(c);
    const declared = Number(c.req.header('content-length') ?? 0);
    const limit = (options.partSize ?? 4 * 1024 * 1024) + 1024;
    if (declared > limit) throw new HttpError(413, 'too_large', 'Part is larger than the part size');
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (bytes.length > limit) throw new HttpError(413, 'too_large', 'Part is larger than the part size');
    return c.json({ upload: uploadJson(await uploads.putPart(id, c.get('user').id, Number(c.req.param('index')), bytes)) });
  });

  /** Confirms receipt once every part is present and the file checks out. Safe to repeat. */
  api.post('/clips/:id/complete', async (c) => {
    const s = await uploads.complete(idParam(c), c.get('user').id);
    return c.json({ upload: uploadJson(s), clip: clipJson(clipFor(s.submissionId, c.get('user')), c.get('user')) });
  });

  api.delete('/clips/:id/upload', async (c) => c.json({ upload: uploadJson(await uploads.cancel(idParam(c), c.get('user').id)) }));

  // ---- Clips ----
  api.get('/clips', (c) => {
    const me = c.get('user');
    const scope = c.req.query('scope') ?? 'mine';
    let rows: ClipRow[];
    if (scope === 'mine') rows = db.prepare(`${CLIP_SELECT} WHERE c.user_id = ? ORDER BY c.created_at DESC`).all(me.id) as unknown as ClipRow[];
    else if (scope === 'approved') {
      const eventId = c.req.query('eventId');
      rows = (eventId
        ? db.prepare(`${CLIP_SELECT} WHERE c.state = 'approved' AND c.event_id = ? ORDER BY c.created_at DESC`).all(eventId)
        : db.prepare(`${CLIP_SELECT} WHERE c.state = 'approved' ORDER BY c.created_at DESC`).all()) as unknown as ClipRow[];
    }
    else if (scope === 'all' && me.role === 'admin') rows = db.prepare(`${CLIP_SELECT} ORDER BY c.created_at DESC`).all() as unknown as ClipRow[];
    else throw new HttpError(400, 'invalid', 'Unknown scope');
    return c.json({ clips: rows.map((r) => clipJson(r, me)) });
  });
  api.get('/clips/:id', (c) => c.json({ clip: clipJson(clipFor(idParam(c), c.get('user')), c.get('user')) }));

  api.post('/clips/:id/withdraw', (c) => {
    const me = c.get('user');
    const clip = clipFor(idParam(c), me);
    if (clip.user_id !== me.id && me.role !== 'admin') throw new HttpError(403, 'forbidden', 'Only the contributor can withdraw a clip');
    db.prepare("UPDATE clips SET state = 'withdrawn' WHERE id = ?").run(clip.id);
    audit(db, me.id, 'clip.withdraw', clip.id);
    return c.json({ clip: clipJson(clipFor(clip.id, me), me) });
  });

  const sendFile = (c: Context<Env>, path: string, type: string) => {
    const size = statSync(path).size;
    const range = /^bytes=(\d*)-(\d*)$/.exec(c.req.header('range') ?? '');
    const headers: Record<string, string> = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'private, no-store' };
    if (!range || (range[1] === '' && range[2] === '')) {
      return new Response(Readable.toWeb(createReadStream(path)) as ReadableStream, { headers: { ...headers, 'content-length': String(size) } });
    }
    const start = range[1] === '' ? Math.max(0, size - Number(range[2])) : Number(range[1]);
    const end = range[1] === '' || range[2] === '' ? size - 1 : Math.min(Number(range[2]), size - 1);
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    return new Response(Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream, {
      status: 206,
      headers: { ...headers, 'content-length': String(end - start + 1), 'content-range': `bytes ${start}-${end}/${size}` },
    });
  };
  const TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm' };

  /** The clip itself: the browser-friendly copy when it exists. Withdrawn and rejected footage is served to no one but staff. */
  api.get('/clips/:id/media', (c) => {
    const me = c.get('user');
    const clip = clipFor(idParam(c), me);
    if (['withdrawn', 'rejected'].includes(clip.state) && !canReview(me)) throw new HttpError(404, 'not_found', 'Clip not available');
    const path = clip.proxy_path && existsSync(clip.proxy_path) ? clip.proxy_path : clip.original_path;
    if (!existsSync(path)) throw new HttpError(404, 'not_found', 'Media not found');
    return sendFile(c, path, TYPES[extname(path)] ?? 'application/octet-stream');
  });
  api.get('/clips/:id/thumb', (c) => {
    const me = c.get('user');
    const clip = clipFor(idParam(c), me);
    if (['withdrawn', 'rejected'].includes(clip.state) && !canReview(me)) throw new HttpError(404, 'not_found', 'Clip not available');
    if (!clip.thumb_path || !existsSync(clip.thumb_path)) throw new HttpError(404, 'not_found', 'No thumbnail');
    return sendFile(c, clip.thumb_path, 'image/jpeg');
  });

  // ---- Review ----
  api.get('/review/queue', (c) => {
    const me = c.get('user');
    if (!canReview(me)) throw new HttpError(403, 'forbidden', 'Reviewers only');
    // A Reviewer never sees their own submissions here.
    const rows = db.prepare(`${CLIP_SELECT} WHERE c.state IN ('awaiting_review', 'held') AND c.user_id != ? ORDER BY c.created_at`).all(me.id) as unknown as ClipRow[];
    return c.json({ clips: rows.map((r) => clipJson(r, me)) });
  });
  api.post('/review/:id/decision', async (c) => {
    const me = c.get('user');
    if (!canReview(me)) throw new HttpError(403, 'forbidden', 'Reviewers only');
    const input = await body(c, z.object({ decision: z.enum(['approve', 'reject', 'hold']), reason: z.string().trim().max(500).default('') }));
    const clip = clipFor(idParam(c), me);
    if (clip.user_id === me.id) throw new HttpError(403, 'own_clip', 'You cannot review your own clip');
    if (input.decision !== 'approve' && !input.reason) throw new HttpError(400, 'reason_required', 'Give a reason to reject or hold a clip');
    const state = { approve: 'approved', reject: 'rejected', hold: 'held' }[input.decision];
    // Only a clip still waiting can be decided, so two Reviewers cannot both commit.
    const done = db.prepare("UPDATE clips SET state = ?, reviewed_by = ?, reviewed_at = ?, review_reason = ? WHERE id = ? AND state IN ('awaiting_review', 'held')").run(state, me.id, Date.now(), input.reason || null, clip.id);
    if (done.changes === 0) throw new HttpError(409, 'stale', 'This clip has already been decided or withdrawn');
    audit(db, me.id, `clip.${input.decision}`, `${clip.id} ${input.reason}`.trim());
    return c.json({ clip: clipJson(clipFor(clip.id, me), me) });
  });

  // ---- Administration ----
  const admin = new Hono<Env>();
  admin.use('*', requireAdmin);

  admin.get('/users', (c) => c.json({ users: users.list().map(publicUser) }));
  admin.post('/users', async (c) => {
    const input = await body(c, z.object({ email, name: z.string().trim().min(1).max(80), password, role: z.enum(['admin', 'member']).default('member'), badges: z.array(z.enum(BADGES)).default([]) }));
    if (users.byEmail(input.email)) throw new HttpError(409, 'email_taken', 'An account with that email already exists');
    const user = await users.create(input);
    audit(db, c.get('user').id, 'user.create', user.email);
    return c.json({ user: publicUser(user) });
  });
  admin.patch('/users/:id', async (c) => {
    const me = c.get('user');
    const target = users.byId(c.req.param('id'));
    if (!target) throw new HttpError(404, 'not_found', 'User not found');
    const input = await body(c, z.object({ name: z.string().trim().min(1).max(80).optional(), role: z.enum(['admin', 'member']).optional(), badges: z.array(z.enum(BADGES)).optional(), disabled: z.boolean().optional(), password: password.optional() }));
    const losesAdmin = target.role === 'admin' && !target.disabled && (input.role === 'member' || input.disabled === true);
    if (losesAdmin && users.adminCount() <= 1) throw new HttpError(409, 'last_admin', 'There must be at least one active administrator');
    if (target.id === me.id && input.disabled) throw new HttpError(409, 'self', 'You cannot disable your own account');
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    const user = (await users.update(target.id, patch))!;
    audit(db, me.id, 'user.update', `${user.email} ${Object.keys(patch).join(',')}`);
    return c.json({ user: publicUser(user) });
  });

  const eventInput = z.object({ name: z.string().trim().min(1).max(120), venue: z.string().trim().max(120).default(''), startsAt: z.number().int(), endsAt: z.number().int(), captureOpen: z.boolean().default(true), terms: z.string().max(5000).default('') });
  admin.post('/events', async (c) => {
    const e = await body(c, eventInput);
    if (e.endsAt <= e.startsAt) throw new HttpError(400, 'invalid', 'The event must end after it starts');
    const id = newId('evt');
    db.prepare('INSERT INTO events (id, name, venue, starts_at, ends_at, capture_open, terms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, e.name, e.venue, e.startsAt, e.endsAt, e.captureOpen ? 1 : 0, e.terms, Date.now());
    audit(db, c.get('user').id, 'event.create', e.name);
    return c.json({ event: eventJson(db.prepare('SELECT * FROM events WHERE id = ?').get(id) as Record<string, unknown>) });
  });
  admin.patch('/events/:id', async (c) => {
    const id = c.req.param('id');
    const current = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!current) throw new HttpError(404, 'not_found', 'Event not found');
    const e = { ...eventJson(current), ...(await body(c, eventInput.partial())) } as z.infer<typeof eventInput>;
    if (e.endsAt <= e.startsAt) throw new HttpError(400, 'invalid', 'The event must end after it starts');
    db.prepare('UPDATE events SET name = ?, venue = ?, starts_at = ?, ends_at = ?, capture_open = ?, terms = ? WHERE id = ?').run(e.name, e.venue, e.startsAt, e.endsAt, e.captureOpen ? 1 : 0, e.terms, id);
    audit(db, c.get('user').id, 'event.update', e.name);
    return c.json({ event: eventJson(db.prepare('SELECT * FROM events WHERE id = ?').get(id) as Record<string, unknown>) });
  });

  admin.get('/settings', async (c) => c.json({ settings: settings.forAdmin(), ffmpeg: await ffmpegAvailable() }));
  admin.put('/settings/general', async (c) => {
    settings.setGeneral(await c.req.json());
    audit(db, c.get('user').id, 'settings.general');
    return c.json({ settings: settings.forAdmin() });
  });
  admin.put('/settings/smtp', async (c) => {
    settings.setSmtp(await c.req.json());
    audit(db, c.get('user').id, 'settings.smtp');
    return c.json({ settings: settings.forAdmin() });
  });
  admin.put('/settings/inference', async (c) => {
    settings.setInference(await c.req.json());
    audit(db, c.get('user').id, 'settings.inference');
    return c.json({ settings: settings.forAdmin() });
  });

  /** Sends a test message. With a body of SMTP settings, tests those before they are saved; a blank password means the saved one. */
  admin.post('/settings/smtp/test', async (c) => {
    const input = await body(c, z.object({ to: email, smtp: SmtpSchema.extend({ password: z.string().nullable().optional() }).optional() }));
    const saved = settings.smtp;
    const smtp = input.smtp ? { ...input.smtp, password: input.smtp.password || (input.smtp.password === null ? '' : saved.password) } : { ...saved, enabled: true };
    try {
      await mailer.send({ to: input.to, subject: `${settings.general.siteName} test message`, text: 'This is a test message. Your email settings work.\n' }, smtp);
    } catch (e) {
      if (e instanceof MailNotConfigured) throw new HttpError(400, 'not_configured', 'Enter a host and a from address first');
      throw new HttpError(502, 'smtp_failed', e instanceof Error ? e.message : 'Sending failed');
    }
    return c.json({ ok: true });
  });

  /** Tests a provider. Give `providerId` for a saved one, or `provider` for one being edited (a blank key means the saved key). */
  const providerInput = z.object({ providerId: z.string().optional(), provider: ProviderSchema.extend({ id: z.string().optional(), apiKey: z.string().nullable().optional() }).optional(), model: z.string().max(120).default('') });
  const resolveProvider = (input: z.infer<typeof providerInput>) => {
    const saved = settings.inference.providers.find((p) => p.id === (input.providerId ?? input.provider?.id));
    if (input.provider) return { ...input.provider, id: saved?.id ?? 'unsaved', apiKey: input.provider.apiKey || (input.provider.apiKey === null ? '' : (saved?.apiKey ?? '')) };
    if (!saved) throw new HttpError(404, 'not_found', 'Provider not found');
    return saved;
  };
  admin.post('/inference/test', async (c) => {
    const input = await body(c, providerInput);
    try {
      return c.json({ ok: true, message: await makeClient(resolveProvider(input)).test(input.model) });
    } catch (e) {
      if (e instanceof InferenceError) throw new HttpError(502, 'provider_failed', e.message);
      throw e;
    }
  });
  admin.post('/inference/models', async (c) => {
    const input = await body(c, providerInput);
    try {
      return c.json({ models: (await makeClient(resolveProvider(input)).listModels()).sort() });
    } catch (e) {
      if (e instanceof InferenceError) throw new HttpError(502, 'provider_failed', e.message);
      throw e;
    }
  });

  admin.get('/audit', (c) =>
    c.json({ entries: db.prepare('SELECT a.id, a.at, a.action, a.detail, u.email AS actor FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 200').all() }),
  );

  api.route('/admin', admin);
  app.route('/api', api);
  app.all('/api/*', (c) => c.json({ error: { code: 'not_found', message: 'No such endpoint' } }, 404));

  // ---- The built web app, when present ----
  const webDir = options.webDir && existsSync(join(options.webDir, 'index.html')) ? resolve(options.webDir) : undefined;
  const STATIC: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
  app.get('*', async (c) => {
    if (!webDir) return c.text('The API is running. Build the web app (npm run build -w @playerplus/web) or use its dev server.', 200);
    const requested = resolve(join(webDir, decodeURIComponent(new URL(c.req.url).pathname)));
    const inside = requested.startsWith(webDir + '/') && existsSync(requested) && statSync(requested).isFile();
    const file = inside ? requested : join(webDir, 'index.html');
    return new Response(await readFile(file), { headers: { 'content-type': STATIC[extname(file)] ?? 'application/octet-stream', 'cache-control': file.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' } });
  });

  /** First run: an administrator to sign in with, and one event to submit to. */
  const bootstrap = async (): Promise<{ email: string; password: string } | undefined> => {
    await mkdir(join(dataDir, 'clips'), { recursive: true });
    if (db.prepare('SELECT COUNT(*) AS n FROM events').get()!.n === 0) {
      const now = Date.now();
      db.prepare('INSERT INTO events (id, name, venue, starts_at, ends_at, capture_open, terms, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)').run(
        newId('evt'), 'Static Bloom', 'The Arcade, London', now - 3600_000, now + 30 * 86400_000,
        'Film the stage from your seat. Keep aisles clear and respect nearby fans. A Reviewer checks your clip before a Director or a replay can use it. Approved clips can appear in Director feeds and members’ personal replays.', now,
      );
    }
    if (users.count() > 0) return undefined;
    const creds = { email: process.env.ADMIN_EMAIL ?? 'admin@example.com', password: process.env.ADMIN_PASSWORD ?? newId('pw').slice(3) + newId('x').slice(2) };
    await users.create({ ...creds, name: 'Administrator', role: 'admin', badges: ['reviewer'] });
    return creds;
  };

  return { app, db, settings, users, bootstrap, idle: () => queue, close: () => db.close() };
}
