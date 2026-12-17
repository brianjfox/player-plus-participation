import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { normalizeServerUrl } from '../api';
import { useSession } from '../session';
import { Button, Field, H1, Micro, Note, P, Panel, Small } from '../ui';

/** First the server address, then sign in or create an account. */
export function Connect() {
  const insets = useSafeAreaInsets();
  const session = useSession();
  const [address, setAddress] = useState(session.serverUrl);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const connected = !!session.serverUrl && !!session.config;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: insets.top + 36, paddingBottom: insets.bottom + 30, gap: 20 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: 6 }}>
          <Micro>{session.config?.siteName ?? 'Player+'}</Micro>
          <H1>{!connected ? 'Connect to a server' : mode === 'login' ? 'Sign in' : 'Create your account'}</H1>
        </View>

        {!connected ? (
          <Panel>
            <Field label="Server address" value={address} onChangeText={setAddress} placeholder="192.168.1.20:8787" autoCapitalize="none" autoCorrect={false} keyboardType="url" returnKeyType="go" hint="The address the Player+ server prints when it starts. The phone must be on the same network." onSubmitEditing={() => void run(() => session.connect(normalizeServerUrl(address)))} />
            {error ? <Note tone="danger" text={error} /> : null}
            <Button label="Connect" busy={busy} disabled={!address.trim()} onPress={() => void run(() => session.connect(normalizeServerUrl(address)))} />
          </Panel>
        ) : (
          <>
            <Panel>
              <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="email" />
              {mode === 'register' && <Field label="Name" value={name} onChangeText={setName} textContentType="name" autoComplete="name" maxLength={80} />}
              <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry textContentType={mode === 'login' ? 'password' : 'newPassword'} hint={mode === 'register' ? 'At least 10 characters.' : undefined} />
              {error ? <Note tone="danger" text={error} /> : null}
              <Button label={mode === 'login' ? 'Sign in' : 'Create account'} busy={busy} disabled={!email.trim() || !password || (mode === 'register' && !name.trim())} onPress={() => void run(() => session.signIn(mode, mode === 'login' ? { email: email.trim(), password } : { email: email.trim(), password, name: name.trim() }))} />
            </Panel>
            {mode === 'login' && session.config?.allowRegistration && <Button variant="quiet" small label="Create an account" onPress={() => { setMode('register'); setError(''); }} />}
            {mode === 'register' && <Button variant="quiet" small label="Sign in instead" onPress={() => { setMode('login'); setError(''); }} />}
            <View style={{ alignItems: 'center', gap: 4 }}>
              <Small>{session.serverUrl}</Small>
              <Button variant="quiet" small label="Use a different server" onPress={() => void session.forgetServer()} />
            </View>
            <P>Forgot your password? Reset it from the web app at the address above.</P>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
