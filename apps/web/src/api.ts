/** Client for the Player+ API. The browser signs in with a cookie, so no token handling here. */

export type Badge = 'reviewer' | 'cameraperson' | 'editor' | 'director';
export const BADGES: Badge[] = ['reviewer', 'cameraperson', 'editor', 'director'];
export interface User { id: string; email: string; name: string; role: 'admin' | 'member'; badges: Badge[]; disabled: boolean; createdAt: number; lastLoginAt: number | null }
export interface Config { siteName: string; allowRegistration: boolean; maxClipSeconds: number; maxUploadMb: number; requireDeviceCheck: boolean; emailEnabled: boolean }
export interface EventInfo { id: string; name: string; venue: string; startsAt: number; endsAt: number; captureOpen: boolean; terms: string }
export type ClipState = 'awaiting_review' | 'held' | 'approved' | 'rejected' | 'withdrawn';
export interface Screening { ok: boolean; provider: string; model: string; at: number; frames?: number; error?: string; result?: { looksUsable: boolean; summary: string; concerns: string[]; subjects: string[] } }
export interface Clip {
  id: string; eventId: string; eventName: string | null; title: string; state: ClipState; sourceLabel: string; reviewPath: 'screened' | 'cameraperson' | 'unscreened';
  sizeBytes: number; durationMs: number | null; width: number | null; height: number | null; capturedAt: number | null; createdAt: number;
  processing: string; hasThumb: boolean; owner: { id: string; name: string }; mine: boolean; reviewReason: string | null; reviewedAt: number | null; analysis: Screening | null;
}
export interface UploadStatus { id: string; state: 'open' | 'received' | 'cancelled'; sizeBytes: number; partSize: number; partCount: number; confirmedParts: number[] }
export interface General { siteName: string; publicUrl: string; allowRegistration: boolean; maxClipSeconds: number; maxUploadMb: number; requireDeviceCheck: boolean }
export interface Smtp { enabled: boolean; host: string; port: number; security: 'starttls' | 'tls' | 'none'; username: string; password?: string | null; passwordSet?: boolean; fromName: string; fromAddress: string }
export interface Provider { id?: string; name: string; kind: 'anthropic' | 'openai' | 'openai_compatible'; baseUrl: string; apiKey?: string | null; apiKeySet?: boolean; enabled: boolean }
export interface Inference { providers: Provider[]; tasks: { clipScreening: { enabled: boolean; providerId: string | null; model: string; frames: number } } }
export interface AdminSettings { general: General; smtp: Smtp; inference: Inference }
export interface AuditEntry { id: number; at: number; action: string; detail: string | null; actor: string | null }

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function api<T>(method: string, path: string, json?: unknown, body?: Blob): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, credentials: 'same-origin', ...(json !== undefined ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(json) } : body ? { body } : {}) });
  } catch {
    throw new ApiError(0, 'offline', 'Cannot reach the server. Check your connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data?.error?.code ?? 'error', data?.error?.message ?? `Request failed (${res.status})`);
  return data as T;
}

const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Uploads a file in parts. The upload ID is remembered against the file, so choosing the
 * same file again after a failure or a reload sends only the parts the server does not have.
 */
export async function uploadClip(file: File, eventId: string, title: string, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<Clip> {
  const key = `pp-upload:${eventId}:${file.name}:${file.size}:${file.lastModified}`;
  const id = localStorage.getItem(key) ?? `web-${randomId()}`;
  localStorage.setItem(key, id);
  try {
    const { upload } = await api<{ upload: UploadStatus }>('POST', '/clips', { id, eventId, sizeBytes: file.size, title, fileName: file.name, capturedAt: file.lastModified });
    const have = new Set(upload.confirmedParts);
    for (let i = 0; i < upload.partCount; i++) {
      signal?.throwIfAborted();
      if (!have.has(i)) {
        const part = file.slice(i * upload.partSize, (i + 1) * upload.partSize);
        for (let attempt = 0; ; attempt++) {
          try {
            await api('PUT', `/clips/${id}/parts/${i}`, undefined, part);
            break;
          } catch (e) {
            const retry = e instanceof ApiError && (e.status === 0 || e.status >= 500) && attempt < 4;
            if (!retry) throw e;
            await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
          }
        }
      }
      onProgress((i + 1) / upload.partCount);
    }
    const done = await api<{ clip: Clip }>('POST', `/clips/${id}/complete`);
    localStorage.removeItem(key);
    return done.clip;
  } catch (e) {
    // A refusal is final for this ID; a dropped connection is not.
    if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401) localStorage.removeItem(key);
    throw e;
  }
}

export const formatBytes = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`);
export const formatDuration = (ms: number | null) => (ms === null ? '' : `${Math.floor(ms / 60000)}:${String(Math.round((ms % 60000) / 1000)).padStart(2, '0')}`);
export const formatWhen = (ms: number | null) => (ms ? new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Never');
