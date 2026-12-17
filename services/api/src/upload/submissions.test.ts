import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { MemoryPartStore, UploadError, Uploads, sha256Hex, type CreateRequest, type PartStore, type ReviewPath } from './submissions.ts';

const PART = 1000;
const clipBytes = (n: number, seed = 1) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed * 7) & 255);
const screened = (bytes: Uint8Array, passed = true, framesChecked = 5): ReviewPath => ({ kind: 'screened', clipSha256: sha256Hex(bytes), passed, framesChecked, checkerVersion: 'test-1' });
const request = (bytes: Uint8Array, over: Partial<CreateRequest> = {}): CreateRequest => ({
  submissionId: 'sub_1', memberId: 'jamie', eventId: 'evt', sha256: sha256Hex(bytes), sizeBytes: bytes.length, path: screened(bytes), ...over,
});
const setup = (badges: string[] = [], parts: PartStore = new MemoryPartStore()) => {
  const uploads = new Uploads({ parts, partSize: PART, hasActiveCamerapersonBadge: async (m) => badges.includes(m) });
  return { uploads, parts };
};
const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof UploadError ? e.code : `unexpected ${e}`));
const partOf = (bytes: Uint8Array, i: number) => bytes.subarray(i * PART, (i + 1) * PART);

test('A01: a transfer interrupted part-way resumes from the last confirmed position under the same ID', async () => {
  const bytes = clipBytes(4500);
  const { uploads } = setup();
  const s = await uploads.create(request(bytes));
  assert.equal(s.partCount, 5);
  await uploads.putPart('sub_1', 'jamie', 0, partOf(bytes, 0));
  await uploads.putPart('sub_1', 'jamie', 1, partOf(bytes, 1));
  // Connectivity is lost. The app restarts and asks again with the same ID.
  const resumed = await uploads.create(request(bytes));
  assert.equal(resumed.confirmedThrough, 2000);
  assert.equal(await code(uploads.complete('sub_1', 'jamie')), 'incomplete');
  for (const i of [2, 3, 4]) await uploads.putPart('sub_1', 'jamie', i, partOf(bytes, i));
  const done = await uploads.complete('sub_1', 'jamie');
  assert.equal(done.state, 'received');
  assert.equal(done.confirmedThrough, 4500);
  // Retries after confirmation change nothing.
  await uploads.complete('sub_1', 'jamie');
  await uploads.putPart('sub_1', 'jamie', 0, partOf(bytes, 0));
  assert.equal(uploads.receipts, 1);
});

test('A02: only an active Cameraperson badge skips the device check, and the label follows the path', async () => {
  const bytes = clipBytes(1500);
  const { uploads } = setup(['alex']);
  const viaBadge = await uploads.create(request(bytes, { submissionId: 'a', memberId: 'alex', path: { kind: 'cameraperson' } }));
  assert.equal(viaBadge.sourceLabel, 'cameraperson');
  // A Reviewer-only or plain Participant account claiming the shortcut is refused.
  assert.equal(await code(uploads.create(request(bytes, { submissionId: 'b', path: { kind: 'cameraperson' } }))), 'no_cameraperson_badge');
  const viaCheck = await uploads.create(request(bytes, { submissionId: 'c' }));
  assert.equal(viaCheck.sourceLabel, 'participant');
});

test('A03: only a completed pass for this exact clip reaches upload', async () => {
  const bytes = clipBytes(1500);
  const edited = clipBytes(1500, 2);
  const { uploads } = setup();
  assert.equal(await code(uploads.create(request(bytes, { path: screened(bytes, false) }))), 'screening_failed');
  assert.equal(await code(uploads.create(request(bytes, { path: screened(bytes, true, 0) }))), 'screening_required');
  // The clip was changed after the check: the earlier outcome does not carry over.
  assert.equal(await code(uploads.create(request(edited, { path: screened(bytes) }))), 'screening_is_for_another_clip');
  assert.equal(await code(uploads.create(request(bytes))), 'ok');
  // And the ID cannot be reused to slip a different clip in.
  assert.equal(await code(uploads.create(request(edited, { path: screened(edited) }))), 'id_reused_for_different_clip');
});

test('receipt is refused when the assembled file does not match, and the transfer can start again', async () => {
  const bytes = clipBytes(2500);
  const { uploads, parts } = setup();
  await uploads.create(request(bytes));
  await uploads.putPart('sub_1', 'jamie', 0, partOf(bytes, 0));
  await uploads.putPart('sub_1', 'jamie', 1, new Uint8Array(PART)); // corrupted in transit
  await uploads.putPart('sub_1', 'jamie', 2, partOf(bytes, 2));
  assert.equal(await code(uploads.complete('sub_1', 'jamie')), 'hash_mismatch');
  assert.equal((parts as MemoryPartStore).size, 0);
  assert.equal((await uploads.status('sub_1', 'jamie')).confirmedThrough, 0);
  for (const i of [0, 1, 2]) await uploads.putPart('sub_1', 'jamie', i, partOf(bytes, i));
  assert.equal((await uploads.complete('sub_1', 'jamie')).state, 'received');
});

test('wrong-sized parts, other members and unplayable files are refused', async () => {
  const bytes = clipBytes(1500);
  const { uploads } = setup();
  await uploads.create(request(bytes));
  assert.equal(await code(uploads.putPart('sub_1', 'jamie', 0, bytes.subarray(0, 999))), 'bad_part');
  assert.equal(await code(uploads.putPart('sub_1', 'jamie', 1, bytes.subarray(1000, 1400))), 'bad_part');
  assert.equal(await code(uploads.putPart('sub_1', 'jamie', 2, new Uint8Array(1))), 'bad_part');
  assert.equal(await code(uploads.status('sub_1', 'someone_else')), 'not_owner');
  assert.equal(await code(uploads.status('nope', 'jamie')), 'not_found');

  const strict = new Uploads({ parts: new MemoryPartStore(), partSize: PART, hasActiveCamerapersonBadge: async () => false, onVerified: async () => { throw new UploadError('not_playable'); } });
  await strict.create(request(bytes));
  await strict.putPart('sub_1', 'jamie', 0, partOf(bytes, 0));
  await strict.putPart('sub_1', 'jamie', 1, partOf(bytes, 1));
  assert.equal(await code(strict.complete('sub_1', 'jamie')), 'not_playable');
  assert.equal(strict.receipts, 0);
});

test('a clip with no device check is accepted only while the server allows it, and a missing client hash is filled in', async () => {
  const bytes = clipBytes(1500);
  let allow = false;
  const uploads = new Uploads({ parts: new MemoryPartStore(), partSize: PART, hasActiveCamerapersonBadge: async () => false, allowUnscreened: () => allow });
  const bare: CreateRequest = { submissionId: 'sub_u', memberId: 'jamie', eventId: 'evt', sizeBytes: bytes.length, path: { kind: 'unscreened' } };
  assert.equal(await code(uploads.create(bare)), 'screening_required');
  allow = true;
  assert.equal((await uploads.create(bare)).sha256, undefined);
  await uploads.putPart('sub_u', 'jamie', 1, partOf(bytes, 1));
  await uploads.putPart('sub_u', 'jamie', 0, partOf(bytes, 0));
  assert.equal((await uploads.complete('sub_u', 'jamie')).sha256, sha256Hex(bytes));
});

test('cancelling before receipt removes the parts; a received clip cannot be cancelled here', async () => {
  const bytes = clipBytes(1500);
  const { uploads, parts } = setup();
  await uploads.create(request(bytes));
  await uploads.putPart('sub_1', 'jamie', 0, partOf(bytes, 0));
  assert.equal((await uploads.cancel('sub_1', 'jamie')).state, 'cancelled');
  assert.equal((parts as MemoryPartStore).size, 0);
  assert.equal(await code(uploads.putPart('sub_1', 'jamie', 1, partOf(bytes, 1))), 'cancelled');
  assert.equal(await code(uploads.complete('sub_1', 'jamie')), 'cancelled');

  await uploads.create(request(bytes, { submissionId: 'sub_2' }));
  await uploads.putPart('sub_2', 'jamie', 0, partOf(bytes, 0));
  await uploads.putPart('sub_2', 'jamie', 1, partOf(bytes, 1));
  await uploads.complete('sub_2', 'jamie');
  assert.equal(await code(uploads.cancel('sub_2', 'jamie')), 'already_received');
});

test('two simultaneous completes confirm receipt once', async () => {
  const bytes = clipBytes(2000);
  const { uploads } = setup();
  await uploads.create(request(bytes));
  await uploads.putPart('sub_1', 'jamie', 0, partOf(bytes, 0));
  await uploads.putPart('sub_1', 'jamie', 1, partOf(bytes, 1));
  const [a, b] = await Promise.all([uploads.complete('sub_1', 'jamie'), uploads.complete('sub_1', 'jamie')]);
  assert.equal(a.state, 'received');
  assert.equal(b.state, 'received');
  assert.equal(uploads.receipts, 1);
});

/** Storage whose writes sometimes fail, as a dropped connection would. */
class FlakyStore extends MemoryPartStore {
  private readonly fails: () => boolean;
  constructor(fails: () => boolean) { super(); this.fails = fails; }
  override async put(id: string, index: number, bytes: Uint8Array) {
    if (this.fails()) throw new Error('connection lost');
    await super.put(id, index, bytes);
  }
}

test('reliability: whatever is dropped, repeated or reordered, one submission is received with the right bytes', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 6500 }),
      fc.array(fc.boolean(), { minLength: 40, maxLength: 40 }),
      fc.array(fc.nat(), { minLength: 60, maxLength: 60 }),
      async (size, drops, order) => {
        const bytes = clipBytes(size, size);
        let d = 0;
        const store = new FlakyStore(() => drops[d++ % drops.length]! && d < 30);
        const { uploads } = setup([], store);
        // A client that knows nothing but its own ID: it asks what is missing and sends parts in a scrambled order,
        // re-creating, re-sending and trying to complete at arbitrary moments.
        let o = 0;
        for (let round = 0; round < 80; round++) {
          const s = await uploads.create(request(bytes));
          if (s.state === 'received') break;
          const index = order[o++ % order.length]! % s.partCount;
          await uploads.putPart('sub_1', 'jamie', index, partOf(bytes, index)).catch(() => {});
          if (round % 3 === 0) await uploads.complete('sub_1', 'jamie').catch(() => {});
          const missing = Array.from({ length: s.partCount }, (_, i) => i).filter((i) => !s.confirmedParts.includes(i));
          for (const i of missing.slice(0, 2)) await uploads.putPart('sub_1', 'jamie', i, partOf(bytes, i)).catch(() => {});
        }
        const final = await uploads.complete('sub_1', 'jamie');
        assert.equal(final.state, 'received');
        assert.equal(uploads.receipts, 1);
        const stored = new Uint8Array(size);
        for (let i = 0; i < final.partCount; i++) stored.set((await store.get('sub_1', i))!, i * PART);
        assert.equal(sha256Hex(stored), sha256Hex(bytes));
      },
    ),
    { numRuns: 150 },
  );
});
