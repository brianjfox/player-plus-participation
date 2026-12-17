/** Durable stores for uploads: parts on the filesystem, submission records in SQLite. */
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Db } from '../db.ts';
import type { PartStore, RowStore, StoredRow } from './submissions.ts';

/** Submission IDs become directory names, so they are restricted to a safe alphabet. */
export const SUBMISSION_ID = /^[A-Za-z0-9_-]{8,64}$/;

export class FsPartStore implements PartStore {
  private readonly root: string;
  constructor(root: string) {
    this.root = root;
  }
  private dir(id: string): string {
    if (!SUBMISSION_ID.test(id)) throw new Error('bad submission id');
    return join(this.root, id);
  }
  async put(id: string, index: number, bytes: Uint8Array): Promise<void> {
    const dir = this.dir(id);
    await mkdir(dir, { recursive: true });
    // Write beside, then rename: a part is either wholly present or absent.
    const tmp = join(dir, `${index}.${process.pid}.${Date.now()}.tmp`);
    await writeFile(tmp, bytes);
    await rename(tmp, join(dir, `${index}.part`));
  }
  async get(id: string, index: number): Promise<Uint8Array | undefined> {
    try {
      return await readFile(join(this.dir(id), `${index}.part`));
    } catch {
      return undefined;
    }
  }
  async deleteAll(id: string): Promise<void> {
    await rm(this.dir(id), { recursive: true, force: true });
  }
  /** Joins the parts into one file at `dest`. */
  async assemble(id: string, partCount: number, dest: string): Promise<void> {
    await mkdir(dirname(dest), { recursive: true });
    const out = createWriteStream(`${dest}.tmp`);
    try {
      for (let i = 0; i < partCount; i++) await pipeline(createReadStream(join(this.dir(id), `${i}.part`)), out, { end: false });
    } finally {
      await new Promise((resolve) => out.end(resolve));
    }
    await rename(`${dest}.tmp`, dest);
  }
}

export class SqliteRowStore implements RowStore {
  private readonly db: Db;
  constructor(db: Db) {
    this.db = db;
  }
  get(id: string): StoredRow | undefined {
    const r = this.db.prepare('SELECT row FROM submissions WHERE id = ?').get(id) as { row: string } | undefined;
    return r && JSON.parse(r.row);
  }
  put(row: StoredRow): void {
    this.db.prepare('INSERT INTO submissions (id, row) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET row = excluded.row').run(row.req.submissionId, JSON.stringify(row));
  }
}
