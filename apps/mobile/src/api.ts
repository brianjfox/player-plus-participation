/** Client for the Player+ API. The phone signs in with a bearer token kept in the keychain. */
import { fetch as expoFetch } from 'expo/fetch';
import { UploadFailure, type Transport } from './uploadCore';

export type Badge = 'reviewer' | 'cameraperson' | 'editor' | 'director';
export interface User { id: string; email: string; name: string; role: 'admin' | 'member'; badges: Badge[] }
export interface Config { siteName: string; allowRegistration: boolean; maxClipSeconds: number; maxUploadMb: number; requireDeviceCheck: boolean; emailEnabled: boolean }
export interface EventInfo { id: string; name: string; venue: string; startsAt: number; endsAt: number; captureOpen: boolean; terms: string }
export type ClipState = 'awaiting_review' | 'held' | 'approved' | 'rejected' | 'withdrawn';
export interface Clip {
  id: string; eventId: string; eventName: string | null; title: string; state: ClipState; sourceLabel: string; sizeBytes: number; durationMs: number | null;
  createdAt: number; processing: string; hasThumb: boolean; reviewReason: string | null;
}

export { UploadFailure as ApiError };

/** Accepts what people type: "192.168.1.20:8787", "http://host/", "https://example.com". */
export function normalizeServerUrl(input: string): string {
  let url = input.trim().replace(/\/+$/, '');
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
  return url;
}

export class Api implements Transport {
  readonly baseUrl: string;
  token: string | null;
  onSignedOut: () => void = () => {};
  constructor(baseUrl: string, token: string | null = null) {
    this.baseUrl = baseUrl;
    this.token = token;
  }

  get authHeaders(): Record<string, string> {
    return this.token ? { authorization: `Bearer ${this.token}` } : {};
  }

  private async request<T>(method: string, path: string, init: { headers?: Record<string, string>; body?: string | Uint8Array }): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    let res: Awaited<ReturnType<typeof expoFetch>>;
    try {
      res = await expoFetch(`${this.baseUrl}/api${path}`, { method, headers: { ...this.authHeaders, ...init.headers }, body: (init.body ?? null) as BodyInit | null, signal: controller.signal });
    } catch {
      throw new Error('Cannot reach the server. Check the connection and the server address.');
    } finally {
      clearTimeout(timer);
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && this.token && !path.startsWith('/auth/login')) this.onSignedOut();
      throw new UploadFailure(res.status, data?.error?.code ?? 'error', data?.error?.message ?? `The server answered ${res.status}`);
    }
    return data as T;
  }

  json<T>(method: string, path: string, body?: unknown): Promise<T> {
    return this.request<T>(method, path, body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  }

  async putPart(path: string, bytes: Uint8Array): Promise<void> {
    await this.request('PUT', path, { headers: { 'content-type': 'application/octet-stream' }, body: bytes });
  }
}

export const formatBytes = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`);
export const formatDuration = (ms: number | null) => (ms === null ? '' : `${Math.floor(ms / 60000)}:${String(Math.round((ms % 60000) / 1000)).padStart(2, '0')}`);
