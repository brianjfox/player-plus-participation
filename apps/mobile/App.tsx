import { Feather } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { EventInfo } from './src/api';
import { Capture } from './src/screens/Capture';
import { Connect } from './src/screens/Connect';
import { Events } from './src/screens/Events';
import { MyClips } from './src/screens/MyClips';
import { Profile } from './src/screens/Profile';
import { Watch } from './src/screens/Watch';
import { SessionProvider, useSession } from './src/session';
import { c } from './src/theme';
import type { IconName } from './src/ui';
import { UploadsProvider, useUploads } from './src/uploads';

type Tab = 'events' | 'clips' | 'watch' | 'profile';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'events', label: 'Events', icon: 'calendar' },
  { id: 'clips', label: 'My clips', icon: 'film' },
  { id: 'watch', label: 'Watch', icon: 'play-circle' },
  { id: 'profile', label: 'Profile', icon: 'user' },
];

function Main() {
  const insets = useSafeAreaInsets();
  const { ready, user } = useSession();
  const { queue } = useUploads();
  const [tab, setTab] = useState<Tab>('events');
  const [filming, setFilming] = useState<EventInfo | null>(null);

  if (!ready) return <View style={[s.app, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color={c.accent} accessibilityLabel="Loading" /></View>;
  if (!user) return <View style={s.app}><Connect /></View>;
  if (filming) return <Capture event={filming} onClose={() => setFilming(null)} onSubmitted={() => { setFilming(null); setTab('clips'); }} />;

  return (
    <View style={[s.app, { paddingTop: insets.top }]}>
      <View style={{ flex: 1 }}>
        {tab === 'events' && <Events onFilm={setFilming} />}
        {tab === 'clips' && <MyClips />}
        {tab === 'watch' && <Watch />}
        {tab === 'profile' && <Profile />}
      </View>
      <View style={[s.tabs, { paddingBottom: Math.max(insets.bottom, 8) }]} accessibilityRole="tablist">
        {TABS.map((t) => {
          const on = t.id === tab;
          const waiting = t.id === 'clips' ? queue.length : 0;
          return (
            <Pressable key={t.id} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={waiting ? `${t.label}, ${waiting} uploading` : t.label} onPress={() => setTab(t.id)} style={s.tab}>
              <View>
                <Feather name={t.icon} size={22} color={on ? c.accent : c.muted} />
                {waiting > 0 && <View style={s.dot} />}
              </View>
              <Text style={[s.tabText, on && { color: c.accent }]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <UploadsProvider>
          <StatusBar style="light" />
          <Main />
        </UploadsProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  app: { flex: 1, backgroundColor: c.bgDeep },
  tabs: { flexDirection: 'row', backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 6 },
  tab: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 3 },
  tabText: { color: c.muted, fontSize: 11, fontWeight: '600' },
  dot: { position: 'absolute', top: -2, right: -6, width: 9, height: 9, borderRadius: 5, backgroundColor: c.warn },
});
