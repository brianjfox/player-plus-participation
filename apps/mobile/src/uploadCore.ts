/**
 * The upload protocol, with no React Native in it so it can be exercised on a computer.
 *
 * The clip gets its ID on the phone before anything is sent. Every step can be repeated:
 * starting again with the same ID returns what the server already holds, so after a dropped
 * connection or a restarted app only the missing parts are sent.
 */

export interface Transport {
  /** JSON request. Rejects with `UploadFailure` for a refusal, or any other error for a network failure. */
  json<T>(method: string, path: string, body?: unknown): Promise<T>;
  /** Sends one part as the raw request body. */
  putPart(path: string, bytes: Uint8Array): Promise<void>;
}

export interface ClipToSend {
  id: string;
  eventId: string;
  title: string;
  sizeBytes: number;
  fileName: string;
  capturedAt: number | null;
}

interface UploadStatus { state: 'open' | 'received' | 'cancelled'; partSize: number; partCount: number; confirmedParts: number[] }

/** The server understood and said no. Trying again will not help. */
export class UploadFailure extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const isFinal = (e: unknown): boolean => e instanceof UploadFailure && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 408 && e.status !== 429;

export async function sendClip(
  transport: Transport,
  clip: ClipToSend,
  readPart: (offset: number, length: number) => Promise<Uint8Array>,
  onProgress: (fraction: number) => void,
  shouldStop: () => boolean = () => false,
): Promise<'received' | 'stopped'> {
  const { upload } = await transport.json<{ upload: UploadStatus }>('POST', '/clips', clip);
  const have = new Set(upload.confirmedParts);
  if (upload.state !== 'received') {
    for (let i = 0; i < upload.partCount; i++) {
      if (shouldStop()) return 'stopped';
      if (!have.has(i)) {
        const offset = i * upload.partSize;
        const bytes = await readPart(offset, Math.min(upload.partSize, clip.sizeBytes - offset));
        await transport.putPart(`/clips/${clip.id}/parts/${i}`, bytes);
        have.add(i);
      }
      onProgress(have.size / upload.partCount);
    }
  }
  await transport.json('POST', `/clips/${clip.id}/complete`);
  onProgress(1);
  return 'received';
}
