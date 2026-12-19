/** Who is signed in, to which server. The token lives in the keychain; the server address in ordinary storage. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Api, type Config, type User } from './api';

const SERVER_KEY = 'pp.server';
const TOKEN_KEY = 'pp.token';

interface Session {
  ready: boolean;
  serverUrl: string;
  api: Api | null;
  user: User | null;
  config: Config | null;
  /** Checks the address answers like a Player+ server, then remembers it. */
  connect(url: string): Promise<Config>;
  signIn(mode: 'login' | 'register', fields: { email: string; password: string; name?: string }): Promise<void>;
  signOut(): Promise<void>;
  forgetServer(): Promise<void>;
  setUser(user: User): void;
}

/** The keychain on a phone. A browser has none, so the web build (used only to check screens) falls back to ordinary storage. */
const tokenStore =
  Platform.OS === 'web'
    ? { get: () => AsyncStorage.getItem(TOKEN_KEY), set: (v: string) => AsyncStorage.setItem(TOKEN_KEY, v), clear: () => AsyncStorage.removeItem(TOKEN_KEY) }
    : { get: () => SecureStore.getItemAsync(TOKEN_KEY), set: (v: string) => SecureStore.setItemAsync(TOKEN_KEY, v), clear: () => SecureStore.deleteItemAsync(TOKEN_KEY) };

function viaDevServer(): string {
  if (process.env.EXPO_PUBLIC_API_VIA_DEV_SERVER !== '1') return '';
  const host = Constants.expoConfig?.hostUri?.split('/')[0];
  if (!host) return '';
  // A tunnel's host has no port and is served over HTTPS; a local address has a port and is plain HTTP.
  return /:\d+$/.test(host) ? `http://${host}` : `https://${host}`;
}

const Ctx = createContext<Session | null>(null);
export const useSession = () => useContext(Ctx)!;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [serverUrl, setServerUrl] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [config, setConfig] = useState<Config | null>(null);

  const dropToken = useCallback(async () => {
    setToken(null);
    setUser(null);
    await tokenStore.clear().catch(() => {});
  }, []);

  const api = useMemo(() => {
    if (!serverUrl) return null;
    const a = new Api(serverUrl, token);
    a.onSignedOut = () => void dropToken();
    return a;
  }, [serverUrl, token, dropToken]);

  // On launch: restore the server and the session, if they still work.
  useEffect(() => {
    (async () => {
      // Under `npm run phone` the dev server passes /api on to the API, so the server is wherever this app
      // was loaded from. That address changes on every run; the saved sign-in is kept, as it is the same server.
      const given = viaDevServer();
      if (given) await AsyncStorage.setItem(SERVER_KEY, given);
      const url = given || ((await AsyncStorage.getItem(SERVER_KEY)) ?? '');
      const saved = await tokenStore.get().catch(() => null);
      if (url) {
        setServerUrl(url);
        const probe = new Api(url, saved);
        try {
          setConfig(await probe.json<Config>('GET', '/config'));
          if (saved) {
            setUser((await probe.json<{ user: User }>('GET', '/auth/me')).user);
            setToken(saved);
          }
        } catch {
          // Offline, or the session ended. Keep the token when merely offline, so queued uploads resume later.
          if (saved) setToken(saved);
        }
      }
      setReady(true);
    })();
  }, []);

  const value: Session = {
    ready, serverUrl, api, user, config, setUser,
    async connect(url) {
      const found = await new Api(url).json<Config>('GET', '/config');
      if (typeof found?.siteName !== 'string') throw new Error('That address did not answer like a Player+ server.');
      await AsyncStorage.setItem(SERVER_KEY, url);
      setServerUrl(url);
      setConfig(found);
      return found;
    },
    async signIn(mode, fields) {
      if (!serverUrl) throw new Error('Choose a server first.');
      const r = await new Api(serverUrl).json<{ token: string; user: User }>('POST', mode === 'login' ? '/auth/login' : '/auth/register', fields);
      await tokenStore.set(r.token);
      setToken(r.token);
      setUser(r.user);
    },
    async signOut() {
      await api?.json('POST', '/auth/logout').catch(() => {});
      await dropToken();
    },
    async forgetServer() {
      await dropToken();
      await AsyncStorage.removeItem(SERVER_KEY);
      setServerUrl('');
      setConfig(null);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
