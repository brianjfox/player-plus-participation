import { Alert, ScrollView, View } from 'react-native';
import { useSession } from '../session';
import { useUploads } from '../uploads';
import { Button, H1, H2, Note, Panel, Pill, Small } from '../ui';

export function Profile() {
  const { user, serverUrl, config, signOut } = useSession();
  const { queue } = useUploads();
  if (!user) return null;
  const leave = () => {
    if (!queue.length) return void signOut();
    Alert.alert('Sign out?', `${queue.length === 1 ? 'One clip has' : `${queue.length} clips have`} not finished uploading. They stay on this phone and continue when you sign in again with the same account.`, [
      { text: 'Stay signed in', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
      <H1>Profile</H1>
      <Panel>
        <H2>{user.name}</H2>
        <Small>{user.email}</Small>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Pill label={user.role === 'admin' ? 'Administrator' : 'Member'} tone={user.role === 'admin' ? 'accent' : 'muted'} />
          {user.badges.map((b) => <Pill key={b} label={b[0]!.toUpperCase() + b.slice(1)} tone="info" />)}
        </View>
      </Panel>
      <Panel>
        <H2>Server</H2>
        <Small>{config?.siteName} · {serverUrl}</Small>
        <Small>Change your name or password, review clips and manage settings in the web app at that address.</Small>
      </Panel>
      {!serverUrl.startsWith('https://') && <Note tone="warn" text="This connection is not encrypted. That is fine on your own network for testing; use an https address anywhere else." />}
      <Button variant="secondary" label="Sign out" icon="log-out" onPress={leave} />
    </ScrollView>
  );
}
