/**
 * The upload queue. A submitted clip is copied into the app's own storage and listed here
 * until the server confirms receipt, so it survives a dropped connection or a closed app.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useSession } from './session';
import { isFinal, sendClip } from './uploadCore';

const QUEUE_KEY = 'pp.uploads';
const folder = () => new Directory(Paths.document, 'uploads');

export interface QueuedClip {
  id: string;
  eventId: string;
  eventName: string;
  title: string;
  /** File name inside the uploads folder. The folder's full path can change between app updates, so it is not stored. */
  fileName: string;
  sizeBytes: number;
  capturedAt: number;
  progress: number;
  state: 'waiting' | 'uploading' | 'failed';
  error?: string;
}

interface Uploads {
  queue: QueuedClip[];
  /** Bumps when a clip is confirmed received, so lists can refresh. */
  received: number;
  submit(input: { uri: string; eventId: string; eventName: string; title: string }): Promise<void>;
  retry(id: string): void;
  discard(id: string): Promise<void>;
}
const Ctx = createContext<Uploads | null>(null);
export const useUploads = () => useContext(Ctx)!;

export function UploadsProvider({ children }: { children: ReactNode }) {
  const { api, user } = useSession();
  const [queue, setQueue] = useState<QueuedClip[]>([]);
  const [received, setReceived] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const queueRef = useRef<QueuedClip[]>([]);
  const running = useRef(false);

  const save = useCallback((next: QueuedClip[]) => {
    queueRef.current = next;
    setQueue(next);
    void AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  }, []);
  const patch = useCallback((id: string, change: Partial<QueuedClip>) => save(queueRef.current.map((q) => (q.id === id ? { ...q, ...change } : q))), [save]);
  const removeFile = (fileName: string) => {
    try {
      const f = new File(folder(), fileName);
      if (f.exists) f.delete();
    } catch {
      // Already gone.
    }
  };

  useEffect(() => {
    (async () => {
      const stored = JSON.parse((await AsyncStorage.getItem(QUEUE_KEY)) ?? '[]') as QueuedClip[];
      // Anything that was mid-upload when the app closed simply waits its turn again.
      save(stored.map((q) => (q.state === 'uploading' ? { ...q, state: 'waiting' } : q)));
      setLoaded(true);
    })();
  }, [save]);

  const pump = useCallback(async () => {
    if (running.current || !api?.token) return;
    running.current = true;
    try {
      for (;;) {
        const next = queueRef.current.find((q) => q.state === 'waiting');
        if (!next) break;
        patch(next.id, { state: 'uploading', error: undefined });
        const file = new File(folder(), next.fileName);
        if (!file.exists) {
          patch(next.id, { state: 'failed', error: 'The recording is no longer on this phone.' });
          continue;
        }
        const handle = file.open();
        try {
          await sendClip(
            api,
            { id: next.id, eventId: next.eventId, title: next.title, sizeBytes: next.sizeBytes, fileName: next.fileName, capturedAt: next.capturedAt },
            async (offset, length) => {
              handle.offset = offset;
              return handle.readBytes(length);
            },
            (progress) => patch(next.id, { progress }),
          );
          save(queueRef.current.filter((q) => q.id !== next.id));
          removeFile(next.fileName);
          setReceived((n) => n + 1);
        } catch (e) {
          const message = e instanceof Error ? e.message : 'Upload failed';
          // A refusal stays failed until the person acts. A connection problem waits and is tried again.
          patch(next.id, { state: 'failed', error: isFinal(e) ? message : `${message} It will be tried again.` });
          if (!isFinal(e)) break;
        } finally {
          handle.close();
        }
      }
    } finally {
      running.current = false;
    }
  }, [api, patch, save]);

  // Start on launch and sign-in, when the app returns to the front, and every 20 seconds while something is stuck.
  useEffect(() => {
    if (!loaded || !user) return;
    const again = () => {
      const stuck = queueRef.current.filter((q) => q.state === 'failed' && q.error?.endsWith('tried again.'));
      if (stuck.length) save(queueRef.current.map((q) => (stuck.includes(q) ? { ...q, state: 'waiting' } : q)));
      void pump();
    };
    again();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && again());
    const timer = setInterval(again, 20_000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [loaded, user, pump, save]);

  const value: Uploads = {
    queue,
    received,
    async submit({ uri, eventId, eventName, title }) {
      const id = `ios-${Crypto.randomUUID()}`;
      const source = new File(uri);
      const ext = (source.extension || '.mov').toLowerCase();
      const dir = folder();
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
      const kept = new File(dir, `${id}${ext}`);
      await source.copy(kept);
      save([...queueRef.current, { id, eventId, eventName, title, fileName: kept.name, sizeBytes: kept.size, capturedAt: Date.now(), progress: 0, state: 'waiting' }]);
      void pump();
    },
    retry(id) {
      patch(id, { state: 'waiting', error: undefined });
      void pump();
    },
    async discard(id) {
      const item = queueRef.current.find((q) => q.id === id);
      if (!item) return;
      save(queueRef.current.filter((q) => q.id !== id));
      removeFile(item.fileName);
      await api?.json('DELETE', `/clips/${id}/upload`).catch(() => {});
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
