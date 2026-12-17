/** Password hashing, session tokens and encryption of stored secrets. Node built-ins only. */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const N = 32768;
const scryptAsync = (password: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => scrypt(password, salt, 32, { N, r: 8, p: 1, maxmem: 128 * N * 8 * 2 }, (e, key) => (e ? reject(e) : resolve(key))));

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${N}$${salt.toString('base64url')}$${(await scryptAsync(password, salt)).toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, , salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  const actual = await scryptAsync(password, Buffer.from(salt, 'base64url'));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export const newToken = (): string => randomBytes(32).toString('base64url');
export const newId = (prefix: string): string => `${prefix}_${randomBytes(9).toString('base64url')}`;
/** Only the hash of a session or reset token is stored, so a copy of the database cannot be replayed. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Encrypts settings secrets (SMTP password, provider API keys) with a key kept beside the database. */
export class SecretBox {
  private readonly key: Buffer;
  constructor(dataDir: string) {
    const path = join(dataDir, 'secret.key');
    if (process.env.APP_SECRET) {
      this.key = createHash('sha256').update(process.env.APP_SECRET).digest();
    } else {
      if (!existsSync(path)) writeFileSync(path, randomBytes(32), { mode: 0o600 });
      this.key = readFileSync(path);
    }
  }
  seal(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return `enc:v1:${Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url')}`;
  }
  open(sealed: string): string {
    if (!sealed.startsWith('enc:v1:')) return sealed;
    const raw = Buffer.from(sealed.slice(7), 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', this.key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  }
}
