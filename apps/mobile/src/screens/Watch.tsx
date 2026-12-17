import { Feather } from '@expo/vector-icons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { formatDuration, type Clip, type EventInfo } from '../api';
import { useSession } from '../session';
import { c } from '../theme';
import { Button, H1, H2, Note, Panel, Pill, Small } from '../ui';

/** Approved footage for an event. Tap a clip to play it in place. */
export function Watch() {
  const { api } = useSession();
  const [events, setEvents] = useState<EventInfo[]>([]);
  const [eventId, setEventId] = useState('');
  const [clips, setClips] = useState<(Clip & { owner?: { name: string }; mine?: boolean })[] | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = (await api!.json<{ events: EventInfo[] }>('GET', '/events')).events;
      setEvents(list);
      const id = eventId || list[0]?.id || '';
      setClips(id ? (await api!.json<{ clips: Clip[] }>('GET', `/clips?scope=approved&eventId=${encodeURIComponent(id)}`)).clips : []);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load clips');
    }
  }, [api, eventId]);
  useEffect(() => void load(), [load]);
  const chosen = eventId || events[0]?.id;

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} refreshControl={<RefreshControl tintColor={c.accent} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <H1>Watch</H1>
      {events.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {events.map((e) => (
            <Button key={e.id} small variant={e.id === chosen ? 'primary' : 'secondary'} label={e.name} onPress={() => { setPlaying(null); setEventId(e.id); }} />
          ))}
        </ScrollView>
      )}
      {error ? <Note tone="danger" text={error} /> : null}
      {clips?.length === 0 && <Note text="Nothing approved yet. Clips appear here once a Reviewer approves them." />}
      {clips?.map((clip) => (
        <Panel key={clip.id} style={{ padding: 0, overflow: 'hidden' }}>
          {playing === clip.id && api ? (
            <Player uri={`${api.baseUrl}/api/clips/${clip.id}/media`} headers={api.authHeaders} label={clip.title || 'Clip'} />
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel={`Play ${clip.title || 'clip'}`} onPress={() => setPlaying(clip.id)} style={{ aspectRatio: 16 / 9, backgroundColor: '#0b0910', alignItems: 'center', justifyContent: 'center' }}>
              {clip.hasThumb && api ? <Image accessibilityIgnoresInvertColors source={{ uri: `${api.baseUrl}/api/clips/${clip.id}/thumb`, headers: api.authHeaders }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} resizeMode="cover" /> : null}
              <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(16,13,22,0.72)', alignItems: 'center', justifyContent: 'center' }}>
                <Feather name="play" size={22} color="#fff" />
              </View>
            </Pressable>
          )}
          <View style={{ padding: 16, paddingTop: 4, gap: 8 }}>
            <H2>{clip.title || 'Untitled clip'}</H2>
            <Small>{[formatDuration(clip.durationMs), clip.mine ? 'Filmed by you' : clip.owner?.name ? `Filmed by ${clip.owner.name}` : ''].filter(Boolean).join(' · ')}</Small>
            <Pill label={clip.sourceLabel === 'cameraperson' ? 'Cameraperson' : 'Participant'} tone={clip.sourceLabel === 'cameraperson' ? 'good' : 'muted'} icon={clip.sourceLabel === 'cameraperson' ? 'check-circle' : 'user'} />
          </View>
        </Panel>
      ))}
    </ScrollView>
  );
}

function Player({ uri, headers, label }: { uri: string; headers: Record<string, string>; label: string }) {
  const player = useVideoPlayer({ uri, headers }, (p) => p.play());
  return <VideoView player={player} style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000' }} contentFit="contain" nativeControls accessibilityLabel={`${label} video`} />;
}
