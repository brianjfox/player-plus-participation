/** Users, sessions and password resets. */
import type { Db } from './db.ts';
import { hashPassword, hashToken, newId, newToken, verifyPassword } from './crypto.ts';

export const BADGES = ['reviewer', 'cameraperson', 'editor', 'director'] as const;
export type Badge = (typeof BADGES)[number];

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  /** Earned privileges. Every member is a Participant; that is not stored. */
  badges: Badge[];
  disabled: boolean;
  createdAt: number;
  lastLoginAt: number | null;
}

interface Row { id: string; email: string; name: string; password_hash: string; role: 'admin' | 'member'; badges: string; disabled: number; created_at: number; last_login_at: number | null }

const toUser = (r: Row): User => ({
  id: r.id, email: r.email, name: r.name, role: r.role, badges: JSON.parse(r.badges), disabled: r.disabled === 1, createdAt: r.created_at, lastLoginAt: r.last_login_at,
});

export const SESSION_MS = 30 * 24 * 3600 * 1000;
const RESET_MS = 60 * 60 * 1000;
export const MIN_PASSWORD = 10;

export class Users {
  private readonly db: Db;
  constructor(db: Db) {
    this.db = db;
  }

  count(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
  }
  list(): User[] {
    return (this.db.prepare('SELECT * FROM users ORDER BY created_at').all() as unknown as Row[]).map(toUser);
  }
  byId(id: string): User | undefined {
    const r = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Row | undefined;
    return r && toUser(r);
  }
  byEmail(email: string): User | undefined {
    const r = this.db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim()) as Row | undefined;
    return r && toUser(r);
  }

  async create(input: { email: string; name: string; password: string; role?: 'admin' | 'member'; badges?: Badge[] }): Promise<User> {
    const id = newId('usr');
    this.db
      .prepare('INSERT INTO users (id, email, name, password_hash, role, badges, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, input.email.trim().toLowerCase(), input.name.trim(), await hashPassword(input.password), input.role ?? 'member', JSON.stringify(input.badges ?? []), Date.now());
    return this.byId(id)!;
  }

  async update(id: string, patch: { name?: string; role?: 'admin' | 'member'; badges?: Badge[]; disabled?: boolean; password?: string }): Promise<User | undefined> {
    const sets: string[] = [];
    const args: (string | number)[] = [];
    if (patch.name !== undefined) (sets.push('name = ?'), args.push(patch.name.trim()));
    if (patch.role !== undefined) (sets.push('role = ?'), args.push(patch.role));
    if (patch.badges !== undefined) (sets.push('badges = ?'), args.push(JSON.stringify([...new Set(patch.badges)])));
    if (patch.disabled !== undefined) (sets.push('disabled = ?'), args.push(patch.disabled ? 1 : 0));
    if (patch.password !== undefined) (sets.push('password_hash = ?'), args.push(await hashPassword(patch.password)));
    if (sets.length) this.db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...args, id);
    // A disabled account or a changed password ends every existing session.
    if (patch.disabled || patch.password !== undefined) this.endSessions(id);
    return this.byId(id);
  }

  adminCount(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND disabled = 0").get() as { n: number }).n;
  }

  /** Returns the user for a correct password on an enabled account. Takes the same time whether or not the email exists. */
  async authenticate(email: string, password: string): Promise<User | undefined> {
    const r = this.db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim()) as Row | undefined;
    const ok = await verifyPassword(password, r?.password_hash ?? 'scrypt$32768$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    if (!r || !ok || r.disabled) return undefined;
    this.db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(Date.now(), r.id);
    return toUser(r);
  }

  async checkPassword(id: string, password: string): Promise<boolean> {
    const r = this.db.prepare('SELECT password_hash FROM users WHERE id = ?').get(id) as { password_hash: string } | undefined;
    return !!r && verifyPassword(password, r.password_hash);
  }

  startSession(userId: string, userAgent: string | undefined): string {
    const token = newToken();
    const now = Date.now();
    this.db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)').run(hashToken(token), userId, now, now + SESSION_MS, userAgent?.slice(0, 200) ?? null);
    this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
    return token;
  }
  /** Looks the user up afresh on every request, so a changed badge or a disabled account takes effect at once. */
  bySession(token: string): User | undefined {
    const r = this.db
      .prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0')
      .get(hashToken(token), Date.now()) as Row | undefined;
    return r && toUser(r);
  }
  endSession(token: string): void {
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
  }
  endSessions(userId: string): void {
    this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  }

  startReset(userId: string): string {
    const token = newToken();
    this.db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(userId);
    this.db.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hashToken(token), userId, Date.now() + RESET_MS);
    return token;
  }
  /** Single use. Returns the user whose password was changed. */
  async finishReset(token: string, password: string): Promise<User | undefined> {
    const r = this.db.prepare('SELECT user_id FROM password_resets WHERE token_hash = ? AND expires_at > ? AND used_at IS NULL').get(hashToken(token), Date.now()) as { user_id: string } | undefined;
    if (!r) return undefined;
    this.db.prepare('UPDATE password_resets SET used_at = ? WHERE token_hash = ?').run(Date.now(), hashToken(token));
    return this.update(r.user_id, { password });
  }
}
