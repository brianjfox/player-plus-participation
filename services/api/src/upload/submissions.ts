/**
 * Member upload: the server side of "transfer and confirm" (PRD, capture step 4).
 *
 * The phone invents a submission ID before it sends anything and uses it for
 * every retry, so a retried request can never create a second submission.
 * The clip travels in fixed-size parts; any part can be sent again safely, and
 * the phone can ask at any time which parts the server holds. Receipt is
 * confirmed only when every byte is present and the whole file matches the
 * hash the phone declared at the start.
 *
 * Storage, persistence and badge lookup are passed in, so this module is the
 * same against memory in tests and against the filesystem and database in the
 * service.
 */

import { createHash } from 'node:crypto';

export interface PartStore {
  put(submissionId: string, index: number, bytes: Uint8Array): Promise<void>;
  get(submissionId: string, index: number): Promise<Uint8Array | undefined>;
  deleteAll(submissionId: string): Promise<void>;
}

/** How this clip earned its place in the human review queue. */
export type ReviewPath =
  | {
      readonly kind: 'screened';
      /** Hash of the exact clip the phone checked. A changed clip needs its own check. */
      readonly clipSha256: string;
      readonly passed: boolean;
      readonly framesChecked: number;
      readonly checkerVersion: string;
    }
  | { readonly kind: 'cameraperson' }
  /** No device check ran. Accepted only while the server setting that requires one is off. */
  | { readonly kind: 'unscreened' };

export interface CreateRequest {
  readonly submissionId: string;
  readonly memberId: string;
  readonly eventId: string;
  /** Hash of the whole file, when the client can compute it. The server always computes its own. */
  readonly sha256?: string;
  readonly sizeBytes: number;
  readonly path: ReviewPath;
}

export type SubmissionState = 'open' | 'received' | 'cancelled';

export interface Submission {
  readonly submissionId: string;
  readonly memberId: string;
  readonly eventId: string;
  /** As declared by the client until receipt; as computed by the server afterwards. */
  readonly sha256: string | undefined;
  readonly sizeBytes: number;
  readonly partSize: number;
  readonly partCount: number;
  /** Shown to Reviewers throughout: "Cameraperson" or "Participant". */
  readonly sourceLabel: 'cameraperson' | 'participant';
  readonly path: ReviewPath;
  readonly state: SubmissionState;
  /** Indexes the server holds, ascending. */
  readonly confirmedParts: readonly number[];
  /** Bytes confirmed from the start of the file without a hole: the position to resume from. */
  readonly confirmedThrough: number;
}

export type UploadErrorCode =
  | 'not_found'
  | 'not_owner'
  | 'id_reused_for_different_clip'
  | 'screening_required'
  | 'screening_failed'
  | 'screening_is_for_another_clip'
  | 'no_cameraperson_badge'
  | 'too_large'
  | 'bad_part'
  | 'cancelled'
  | 'already_received'
  | 'incomplete'
  | 'hash_mismatch'
  | 'not_playable';

export class UploadError extends Error {
  readonly code: UploadErrorCode;
  constructor(code: UploadErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
  }
}

export interface UploadDeps {
  readonly parts: PartStore;
  /** Checked at submission time, against the current grant, not a cached one. */
  readonly hasActiveCamerapersonBadge: (memberId: string, eventId: string) => Promise<boolean>;
  /** Whether a clip with no device check and no badge may be submitted. */
  readonly allowUnscreened?: () => boolean;
  /**
   * Called once every byte is present and the hash agrees, before receipt is
   * confirmed. Assemble and check the file here; throw `UploadError('not_playable')`
   * to refuse it.
   */
  readonly onVerified?: (submission: Submission) => Promise<void>;
  /** Where submissions are recorded. In memory when omitted. */
  readonly rows?: RowStore;
  readonly partSize?: number;
  readonly maxBytes?: number | (() => number);
}

/** A submission as persisted. Plain JSON. */
export interface StoredRow {
  req: CreateRequest;
  partSize: number;
  partCount: number;
  sourceLabel: 'cameraperson' | 'participant';
  state: SubmissionState;
  have: number[];
  /** Set at receipt. */
  computedSha256?: string;
}

export interface RowStore {
  get(submissionId: string): StoredRow | undefined;
  put(row: StoredRow): void;
}

export class MemoryRowStore implements RowStore {
  private readonly rows = new Map<string, StoredRow>();
  get(id: string) {
    const row = this.rows.get(id);
    return row && structuredClone(row);
  }
  put(row: StoredRow) {
    this.rows.set(row.req.submissionId, structuredClone(row));
  }
}

export const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export class Uploads {
  private readonly rows: RowStore;
  private readonly deps: UploadDeps;
  private readonly partSize: number;
  /** Serializes completion so two simultaneous completes confirm once. */
  private readonly completing = new Map<string, Promise<Submission>>();
  /** Receipts confirmed by this process, for the "at most one submission" reliability test. */
  receipts = 0;

  constructor(deps: UploadDeps) {
    this.deps = deps;
    this.rows = deps.rows ?? new MemoryRowStore();
    this.partSize = deps.partSize ?? 4 * 1024 * 1024;
  }

  private get maxBytes(): number {
    const m = this.deps.maxBytes ?? 600 * 1024 * 1024;
    return typeof m === 'function' ? m() : m;
  }

  /** Idempotent. The same ID with the same clip returns the existing submission, whatever its state. */
  async create(req: CreateRequest): Promise<Submission> {
    const existing = this.rows.get(req.submissionId);
    if (existing) {
      if (existing.req.memberId !== req.memberId) throw new UploadError('not_owner');
      if (existing.req.sha256 !== req.sha256 || existing.req.sizeBytes !== req.sizeBytes || existing.req.eventId !== req.eventId) {
        throw new UploadError('id_reused_for_different_clip');
      }
      return view(existing);
    }
    if (!Number.isInteger(req.sizeBytes) || req.sizeBytes <= 0 || req.sizeBytes > this.maxBytes) throw new UploadError('too_large');

    let sourceLabel: StoredRow['sourceLabel'];
    if (req.path.kind === 'cameraperson') {
      if (!(await this.deps.hasActiveCamerapersonBadge(req.memberId, req.eventId))) throw new UploadError('no_cameraperson_badge');
      sourceLabel = 'cameraperson';
    } else if (req.path.kind === 'unscreened') {
      if (!this.deps.allowUnscreened?.()) throw new UploadError('screening_required');
      sourceLabel = 'participant';
    } else {
      if (req.path.framesChecked < 1) throw new UploadError('screening_required');
      if (req.sha256 !== undefined && req.path.clipSha256 !== req.sha256) throw new UploadError('screening_is_for_another_clip');
      if (!req.path.passed) throw new UploadError('screening_failed');
      sourceLabel = 'participant';
    }
    // A badge check can take time; another request with this ID may have got here first.
    if (this.rows.get(req.submissionId)) return this.create(req);

    const row: StoredRow = { req, partSize: this.partSize, partCount: Math.ceil(req.sizeBytes / this.partSize), sourceLabel, state: 'open', have: [] };
    this.rows.put(row);
    return view(row);
  }

  async status(submissionId: string, memberId: string): Promise<Submission> {
    return view(this.owned(submissionId, memberId));
  }

  /** Idempotent. Sending a part the server already holds changes nothing. */
  async putPart(submissionId: string, memberId: string, index: number, bytes: Uint8Array): Promise<Submission> {
    const row = this.owned(submissionId, memberId);
    if (row.state === 'cancelled') throw new UploadError('cancelled');
    if (row.state === 'received') return view(row);
    if (!Number.isInteger(index) || index < 0 || index >= row.partCount) throw new UploadError('bad_part', `index ${index}`);
    const expected = index === row.partCount - 1 ? row.req.sizeBytes - row.partSize * (row.partCount - 1) : row.partSize;
    if (bytes.length !== expected) throw new UploadError('bad_part', `part ${index} is ${bytes.length} bytes, expected ${expected}`);
    await this.deps.parts.put(submissionId, index, bytes);
    // Only now is the part confirmed; a connection that dies mid-part leaves the record unchanged.
    // Re-read: other parts may have been confirmed while this one was being stored.
    const fresh = this.owned(submissionId, memberId);
    if (fresh.state === 'open' && !fresh.have.includes(index)) {
      fresh.have.push(index);
      this.rows.put(fresh);
    }
    return view(fresh);
  }

  /** Idempotent. Confirms receipt once, after checking the complete file. */
  async complete(submissionId: string, memberId: string): Promise<Submission> {
    const row = this.owned(submissionId, memberId);
    if (row.state === 'cancelled') throw new UploadError('cancelled');
    if (row.state === 'received') return view(row);
    let running = this.completing.get(submissionId);
    if (!running) {
      running = this.finish(submissionId).finally(() => this.completing.delete(submissionId));
      this.completing.set(submissionId, running);
    }
    return running;
  }

  /** Withdrawal before receipt. The local copy on the phone is untouched. */
  async cancel(submissionId: string, memberId: string): Promise<Submission> {
    const row = this.owned(submissionId, memberId);
    if (row.state === 'received') throw new UploadError('already_received', 'withdraw through review instead');
    if (row.state === 'open') {
      row.state = 'cancelled';
      row.have = [];
      this.rows.put(row);
      await this.deps.parts.deleteAll(submissionId);
    }
    return view(row);
  }

  private async finish(submissionId: string): Promise<Submission> {
    let row = this.rows.get(submissionId)!;
    if (row.have.length !== row.partCount) throw new UploadError('incomplete', `${row.have.length} of ${row.partCount} parts`);
    // Hash part by part, so a long clip is never held in memory whole.
    const hash = createHash('sha256');
    for (let i = 0; i < row.partCount; i++) {
      const part = await this.deps.parts.get(submissionId, i);
      if (!part) {
        row = this.rows.get(submissionId)!;
        row.have = row.have.filter((n) => n !== i);
        this.rows.put(row);
        throw new UploadError('incomplete', `part ${i} is missing from storage`);
      }
      hash.update(part);
    }
    const computed = hash.digest('hex');
    if (row.req.sha256 !== undefined && computed !== row.req.sha256) {
      // Something was corrupted in transit. Start the transfer again under the same ID.
      row.have = [];
      this.rows.put(row);
      await this.deps.parts.deleteAll(submissionId);
      throw new UploadError('hash_mismatch');
    }
    row.computedSha256 = computed;
    await this.deps.onVerified?.(view(row));
    const now = this.rows.get(submissionId)!;
    if (now.state !== 'open') return view(now); // cancelled while verifying
    now.state = 'received';
    now.computedSha256 = computed;
    this.rows.put(now);
    this.receipts++;
    return view(now);
  }

  private owned(submissionId: string, memberId: string): StoredRow {
    const row = this.rows.get(submissionId);
    if (!row) throw new UploadError('not_found');
    if (row.req.memberId !== memberId) throw new UploadError('not_owner');
    return row;
  }
}

function view(row: StoredRow): Submission {
  const confirmedParts = row.have.slice().sort((a, b) => a - b);
  let contiguous = 0;
  while (confirmedParts[contiguous] === contiguous) contiguous++;
  return {
    submissionId: row.req.submissionId,
    memberId: row.req.memberId,
    eventId: row.req.eventId,
    sha256: row.computedSha256 ?? row.req.sha256,
    sizeBytes: row.req.sizeBytes,
    partSize: row.partSize,
    partCount: row.partCount,
    sourceLabel: row.sourceLabel,
    path: row.req.path,
    state: row.state,
    confirmedParts,
    confirmedThrough: row.state === 'received' ? row.req.sizeBytes : Math.min(row.req.sizeBytes, contiguous * row.partSize),
  };
}

export class MemoryPartStore implements PartStore {
  private readonly data = new Map<string, Uint8Array>();
  async put(submissionId: string, index: number, bytes: Uint8Array) {
    this.data.set(`${submissionId}/${index}`, bytes.slice());
  }
  async get(submissionId: string, index: number) {
    return this.data.get(`${submissionId}/${index}`);
  }
  async deleteAll(submissionId: string) {
    for (const key of [...this.data.keys()]) if (key.startsWith(`${submissionId}/`)) this.data.delete(key);
  }
  get size() {
    return this.data.size;
  }
}
