import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createApp } from './app.ts';
import type { Provider } from './settings.ts';

const dir = mkdtempSync(join(tmpdir(), 'pp-api-'));
const PART = 16 * 1024;
const screened: string[] = [];
const server = createApp({
  dataDir: join(dir, 'data'),
  partSize: PART,
  log: (l) => process.env.PP_TEST_LOG && console.log(l),
  clientFactory: (p: Provider) => ({
    test: async () => `ok ${p.name} ${p.apiKey}`,
    listModels: async () => ['b-model', 'a-model'],
    screenClip: async (model, frames) => {
      screened.push(`${model}:${frames.length}`);
      return { looksUsable: true, summary: 'A test pattern.', concerns: [], subjects: ['test card'] };
    },
  }),
});
const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

let adminToken = '';
let memberToken = '';
let eventId = '';

type Json = Record<string, any>;
const call = async (method: string, path: string, opts: { token?: string; json?: unknown; body?: Uint8Array; headers?: Record<string, string> } = {}) => {
  const headers: Record<string, string> = { ...opts.headers };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.json !== undefined) headers['content-type'] = 'application/json';
  const res = await server.app.request(`http://localhost/api${path}`, { method, headers, body: opts.json !== undefined ? JSON.stringify(opts.json) : ((opts.body ?? null) as BodyInit | null) });
  const type = res.headers.get('content-type') ?? '';
  return { status: res.status, res, json: (type.includes('json') ? await res.json() : {}) as Json };
};

const uploadFile = async (token: string, id: string, bytes: Uint8Array, extra: Json = {}) => {
  const created = await call('POST', '/clips', { token, json: { id, eventId, sizeBytes: bytes.length, title: 'Test clip', ...extra } });
  if (created.status !== 200) return created;
  for (let i = 0; i < created.json.upload.partCount; i++) {
    const part = await call('PUT', `/clips/${id}/parts/${i}`, { token, body: bytes.subarray(i * PART, (i + 1) * PART) });
    assert.equal(part.status, 200);
  }
  return call('POST', `/clips/${id}/complete`, { token });
};

before(async () => {
  process.env.ADMIN_EMAIL = 'boss@example.com';
  process.env.ADMIN_PASSWORD = 'correct horse battery';
  const created = await server.bootstrap();
  assert.equal(created?.email, 'boss@example.com');
  assert.equal(await server.bootstrap(), undefined, 'bootstrap only creates the administrator once');
  if (hasFfmpeg) {
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'clip.mp4')]);
  }
});
after(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

test('sign in, sessions and registration', async () => {
  assert.equal((await call('GET', '/auth/me')).status, 401);
  assert.equal((await call('POST', '/auth/login', { json: { email: 'boss@example.com', password: 'wrong wrong wrong' } })).status, 401);
  const login = await call('POST', '/auth/login', { json: { email: 'BOSS@example.com', password: 'correct horse battery' } });
  assert.equal(login.status, 200);
  adminToken = login.json.token;
  assert.equal(login.json.user.role, 'admin');
  assert.equal(login.json.user.passwordHash, undefined);
  const cookie = login.res.headers.get('set-cookie') ?? '';
  assert.match(cookie, /pp_session=.*HttpOnly/);

  // The cookie works on its own, but not for a change that comes from another site.
  const session = cookie.split(';')[0]!;
  assert.equal((await call('GET', '/auth/me', { headers: { cookie: session } })).status, 200);
  assert.equal((await call('PATCH', '/auth/me', { headers: { cookie: session, origin: 'https://evil.example' }, json: { name: 'X' } })).status, 403);
  assert.equal((await call('PATCH', '/auth/me', { headers: { cookie: session, origin: 'http://localhost' }, json: { name: 'Boss' } })).status, 200);
  // Behind an HTTPS tunnel the browser's origin is https on the public host, while the server is reached over http.
  assert.equal((await call('PATCH', '/auth/me', { headers: { cookie: session, origin: 'https://pp.example.net', host: 'pp.example.net' }, json: { name: 'Boss' } })).status, 200);
  assert.equal((await call('PATCH', '/auth/me', { headers: { cookie: session, origin: 'https://evil.example', host: 'pp.example.net' }, json: { name: 'X' } })).status, 403);
  const proxied = await call('POST', '/auth/login', { headers: { 'x-forwarded-proto': 'https' }, json: { email: 'boss@example.com', password: 'correct horse battery' } });
  assert.match(proxied.res.headers.get('set-cookie') ?? '', /Secure/);

  assert.equal((await call('POST', '/auth/register', { json: { email: 'fan@example.com', name: 'Fan', password: 'short' } })).status, 400);
  const reg = await call('POST', '/auth/register', { json: { email: 'fan@example.com', name: 'Fan', password: 'a long enough password' } });
  assert.equal(reg.status, 200);
  memberToken = reg.json.token;
  assert.equal(reg.json.user.role, 'member');
  assert.equal((await call('POST', '/auth/register', { json: { email: 'FAN@example.com', name: 'Fan', password: 'a long enough password' } })).status, 409);

  const out = await call('POST', '/auth/login', { json: { email: 'fan@example.com', password: 'a long enough password' } });
  assert.equal((await call('POST', '/auth/logout', { token: out.json.token })).status, 200);
  assert.equal((await call('GET', '/auth/me', { token: out.json.token })).status, 401);
});

test('password reset works once', async () => {
  assert.deepEqual((await call('POST', '/auth/forgot', { json: { email: 'nobody@example.com' } })).json, { ok: true });
  const fan = server.users.byEmail('fan@example.com')!;
  const token = server.users.startReset(fan.id);
  assert.equal((await call('POST', '/auth/reset', { json: { token, password: 'a brand new password' } })).status, 200);
  assert.equal((await call('POST', '/auth/reset', { json: { token, password: 'another new password' } })).status, 400);
  assert.equal((await call('GET', '/auth/me', { token: memberToken })).status, 401, 'old sessions end on reset');
  memberToken = (await call('POST', '/auth/login', { json: { email: 'fan@example.com', password: 'a brand new password' } })).json.token;
  assert.ok(memberToken);
});

test('administration is for administrators, and secrets never come back', async () => {
  assert.equal((await call('GET', '/admin/users', { token: memberToken })).status, 403);
  assert.equal((await call('GET', '/admin/settings', { token: memberToken })).status, 403);
  assert.equal((await call('GET', '/admin/users', { token: adminToken })).json.users.length, 2);

  const smtp = { enabled: true, host: 'smtp.example.com', port: 587, security: 'starttls', username: 'mailer', password: 'smtp-secret', fromName: 'Player+', fromAddress: 'no-reply@example.com' };
  const saved = await call('PUT', '/admin/settings/smtp', { token: adminToken, json: smtp });
  assert.equal(saved.status, 200);
  assert.equal(saved.json.settings.smtp.passwordSet, true);
  assert.ok(!JSON.stringify(saved.json).includes('smtp-secret'));
  assert.ok(!readFileSync(join(dir, 'data', 'app.db')).includes('smtp-secret'), 'stored encrypted');
  // A blank password keeps the stored one.
  await call('PUT', '/admin/settings/smtp', { token: adminToken, json: { ...smtp, password: '', enabled: false } });
  assert.equal(server.settings.smtp.password, 'smtp-secret');

  const inf = await call('PUT', '/admin/settings/inference', {
    token: adminToken,
    json: { providers: [{ name: 'Claude', kind: 'anthropic', baseUrl: '', apiKey: 'sk-test-123', enabled: true }], tasks: { clipScreening: { enabled: false, providerId: null, model: '', frames: 3 } } },
  });
  assert.equal(inf.status, 200);
  const provider = inf.json.settings.inference.providers[0];
  assert.equal(provider.apiKeySet, true);
  assert.ok(!JSON.stringify(inf.json).includes('sk-test-123'));
  assert.equal((await call('POST', '/admin/inference/test', { token: adminToken, json: { providerId: provider.id } })).json.message, 'ok Claude sk-test-123');
  assert.deepEqual((await call('POST', '/admin/inference/models', { token: adminToken, json: { providerId: provider.id } })).json.models, ['a-model', 'b-model']);
  // Testing an edited provider before saving uses the saved key when none is typed.
  assert.equal((await call('POST', '/admin/inference/test', { token: adminToken, json: { provider: { ...provider, name: 'Renamed', apiKey: '' } } })).json.message, 'ok Renamed sk-test-123');

  const on = await call('PUT', '/admin/settings/inference', { token: adminToken, json: { providers: [provider], tasks: { clipScreening: { enabled: true, providerId: provider.id, model: 'a-model', frames: 3 } } } });
  assert.equal(on.status, 200);
  assert.equal(server.settings.inference.providers[0]!.apiKey, 'sk-test-123');
  assert.equal((await call('PUT', '/admin/settings/inference', { token: adminToken, json: { providers: [provider], tasks: { clipScreening: { enabled: true, providerId: 'nope', model: 'a-model', frames: 3 } } } })).status, 400);

  const general = (await call('GET', '/admin/settings', { token: adminToken })).json.settings.general;
  assert.equal((await call('PUT', '/admin/settings/general', { token: adminToken, json: { ...general, maxUploadMb: -1 } })).status, 400);
});

test('user management keeps one administrator', async () => {
  const boss = server.users.byEmail('boss@example.com')!;
  assert.equal((await call('PATCH', `/admin/users/${boss.id}`, { token: adminToken, json: { role: 'member' } })).status, 409);
  assert.equal((await call('PATCH', `/admin/users/${boss.id}`, { token: adminToken, json: { disabled: true } })).status, 409);
  const made = await call('POST', '/admin/users', { token: adminToken, json: { email: 'rev@example.com', name: 'Rev', password: 'reviewer password', badges: ['reviewer'] } });
  assert.equal(made.status, 200);
  assert.deepEqual(made.json.user.badges, ['reviewer']);
  const off = await call('PATCH', `/admin/users/${made.json.user.id}`, { token: adminToken, json: { disabled: true } });
  assert.equal(off.json.user.disabled, true);
  assert.equal((await call('POST', '/auth/login', { json: { email: 'rev@example.com', password: 'reviewer password' } })).status, 401);
  await call('PATCH', `/admin/users/${made.json.user.id}`, { token: adminToken, json: { disabled: false } });
  assert.equal((await call('POST', '/auth/login', { json: { email: 'rev@example.com', password: 'reviewer password' } })).status, 200);
});

test('events', async () => {
  const list = await call('GET', '/events', { token: memberToken });
  assert.equal(list.json.events.length, 1);
  eventId = list.json.events[0].id;
  assert.equal((await call('POST', '/admin/events', { token: memberToken, json: {} })).status, 403);
  const made = await call('POST', '/admin/events', { token: adminToken, json: { name: 'Closed show', startsAt: 1, endsAt: 2, captureOpen: false } });
  assert.equal(made.status, 200);
  const refused = await call('POST', '/clips', { token: memberToken, json: { id: 'closed-event-1', eventId: made.json.event.id, sizeBytes: 10 } });
  assert.equal(refused.json.error.code, 'capture_closed');
  const opened = await call('PATCH', `/admin/events/${made.json.event.id}`, { token: adminToken, json: { captureOpen: true } });
  assert.equal(opened.json.event.captureOpen, true);
  assert.equal(opened.json.event.name, 'Closed show');
});

test('a file that is not video is refused', { skip: !hasFfmpeg }, async () => {
  const done = await uploadFile(memberToken, 'not-a-video-1', new TextEncoder().encode('hello '.repeat(8_000)));
  assert.equal(done.status, 422);
  assert.equal(done.json.error.code, 'not_playable');
  assert.equal((await call('GET', '/clips', { token: memberToken })).json.clips.length, 0);
});

test('upload in parts, resume, process, review and play', { skip: !hasFfmpeg }, async () => {
  const bytes = new Uint8Array(readFileSync(join(dir, 'clip.mp4')));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const id = 'clip-0001-abcdef';
  const create = { id, eventId, sizeBytes: bytes.length, sha256, title: 'Bass solo', fileName: 'IMG_0001.MOV' };

  const started = await call('POST', '/clips', { token: memberToken, json: create });
  assert.equal(started.status, 200);
  const { partCount } = started.json.upload;
  assert.ok(partCount >= 2, 'the test clip spans several parts');
  assert.equal((await call('PUT', `/clips/${id}/parts/0`, { token: adminToken, body: bytes.subarray(0, PART) })).status, 403, 'only the owner uploads');
  await call('PUT', `/clips/${id}/parts/0`, { token: memberToken, body: bytes.subarray(0, PART) });
  assert.equal((await call('POST', `/clips/${id}/complete`, { token: memberToken })).status, 409, 'not complete yet');

  // The app restarts: asking again with the same ID resumes instead of starting over.
  const resumed = await call('POST', '/clips', { token: memberToken, json: create });
  assert.deepEqual(resumed.json.upload.confirmedParts, [0]);
  for (let i = 0; i < partCount; i++) await call('PUT', `/clips/${id}/parts/${i}`, { token: memberToken, body: bytes.subarray(i * PART, (i + 1) * PART) });
  const done = await call('POST', `/clips/${id}/complete`, { token: memberToken });
  assert.equal(done.status, 200);
  assert.equal(done.json.clip.state, 'awaiting_review');
  assert.equal(done.json.clip.title, 'Bass solo');
  assert.equal(done.json.clip.width, 640);
  assert.ok(Math.abs(done.json.clip.durationMs - 2000) < 200);
  assert.equal((await call('POST', `/clips/${id}/complete`, { token: memberToken })).status, 200, 'completing twice is harmless');

  await server.idle();
  const mine = (await call('GET', '/clips', { token: memberToken })).json.clips;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].processing, 'done');
  assert.equal(mine[0].hasThumb, true);
  assert.equal(mine[0].analysis, null, 'contributors do not see screening notes');
  assert.deepEqual(screened, ['a-model:3']);

  // Not visible to other members until approved.
  const other = (await call('POST', '/auth/register', { json: { email: 'other@example.com', name: 'Other', password: 'a long enough password' } })).json.token;
  assert.equal((await call('GET', `/clips/${id}`, { token: other })).status, 404);
  assert.equal((await call('GET', `/clips/${id}/media`, { token: other })).status, 404);
  assert.equal((await call('GET', `/clips/${id}/media`)).status, 401);

  assert.equal((await call('GET', '/review/queue', { token: memberToken })).status, 403);
  const queue = (await call('GET', '/review/queue', { token: adminToken })).json.clips;
  assert.equal(queue.length, 1);
  assert.equal(queue[0].analysis.result.summary, 'A test pattern.');
  assert.equal((await call('POST', `/review/${id}/decision`, { token: adminToken, json: { decision: 'reject' } })).json.error.code, 'reason_required');
  assert.equal((await call('POST', `/review/${id}/decision`, { token: adminToken, json: { decision: 'hold', reason: 'Checking with the venue' } })).json.clip.state, 'held');
  assert.equal((await call('POST', `/review/${id}/decision`, { token: adminToken, json: { decision: 'approve' } })).json.clip.state, 'approved');
  assert.equal((await call('POST', `/review/${id}/decision`, { token: adminToken, json: { decision: 'approve' } })).status, 409);

  assert.equal((await call('GET', `/clips/${id}`, { token: other })).status, 200);
  assert.equal((await call('GET', `/clips?scope=approved&eventId=${eventId}`, { token: other })).json.clips.length, 1);
  assert.equal((await call('GET', '/clips?scope=approved&eventId=other', { token: other })).json.clips.length, 0);
  const whole = await call('GET', `/clips/${id}/media`, { token: other });
  assert.equal(whole.res.headers.get('content-type'), 'video/mp4');
  const size = Number(whole.res.headers.get('content-length'));
  assert.equal((await whole.res.arrayBuffer()).byteLength, size);
  const range = await call('GET', `/clips/${id}/media`, { token: other, headers: { range: 'bytes=10-19' } });
  assert.equal(range.status, 206);
  assert.equal(range.res.headers.get('content-range'), `bytes 10-19/${size}`);
  assert.equal((await range.res.arrayBuffer()).byteLength, 10);
  assert.equal((await call('GET', `/clips/${id}/media`, { token: other, headers: { range: `bytes=${size}-` } })).status, 416);
  assert.equal((await call('GET', `/clips/${id}/thumb`, { token: other })).res.headers.get('content-type'), 'image/jpeg');

  // Withdrawing takes it away from everyone else at once.
  assert.equal((await call('POST', `/clips/${id}/withdraw`, { token: other })).status, 403);
  assert.equal((await call('POST', `/clips/${id}/withdraw`, { token: memberToken })).json.clip.state, 'withdrawn');
  assert.equal((await call('GET', `/clips/${id}/media`, { token: other })).status, 404);
  assert.equal((await call('GET', '/clips?scope=approved', { token: other })).json.clips.length, 0);
});

test('a reviewer cannot decide their own clip, and a wrong hash is refused', { skip: !hasFfmpeg }, async () => {
  const bytes = new Uint8Array(readFileSync(join(dir, 'clip.mp4')));
  const own = await uploadFile(adminToken, 'admin-own-clip-1', bytes);
  assert.equal(own.status, 200);
  assert.equal((await call('GET', '/review/queue', { token: adminToken })).json.clips.length, 0);
  assert.equal((await call('POST', '/review/admin-own-clip-1/decision', { token: adminToken, json: { decision: 'approve' } })).json.error.code, 'own_clip');

  const bad = await uploadFile(memberToken, 'bad-hash-clip-1', bytes, { sha256: 'a'.repeat(64) });
  assert.ok(bad.status >= 400, `refused (${bad.status} ${bad.json.error?.code})`);
  await server.idle();
});

test('upload limits and the audit trail', async () => {
  const general = (await call('GET', '/admin/settings', { token: adminToken })).json.settings.general;
  await call('PUT', '/admin/settings/general', { token: adminToken, json: { ...general, maxUploadMb: 1 } });
  const big = await call('POST', '/clips', { token: memberToken, json: { id: 'too-big-clip-1', eventId, sizeBytes: 2 * 1024 * 1024 } });
  assert.equal(big.status, 413);
  assert.equal((await call('GET', '/config')).json.maxUploadMb, 1);
  const entries = (await call('GET', '/admin/audit', { token: adminToken })).json.entries as { action: string }[];
  assert.ok(entries.some((e) => e.action === 'settings.smtp'));
  assert.equal((await call('GET', '/nope', { token: adminToken })).status, 404);
});
