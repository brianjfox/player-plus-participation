import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import type { EventInfo } from '../api';
import { useSession } from '../session';
import { c } from '../theme';
import { Button, H1, H2, Note, P, Panel, Pill, Small } from '../ui';

const when = (ms: number) => new Date(ms).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function Events({ onFilm }: { onFilm: (event: EventInfo) => void }) {
  const { api, config, user } = useSession();
  const [events, setEvents] = useState<EventInfo[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [agreed, setAgreed] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setEvents((await api!.json<{ events: EventInfo[] }>('GET', '/events')).events);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load events');
    }
  }, [api]);
  useEffect(() => void load(), [load]);

  const blocked = !!config?.requireDeviceCheck && !user?.badges.includes('cameraperson');
  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} refreshControl={<RefreshControl tintColor={c.accent} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <H1>Events</H1>
      {error ? <Note tone="danger" text={error} /> : null}
      {blocked && <Note tone="warn" text="This server only accepts clips that have passed the phone check, which this prototype does not include. Ask an administrator for the Cameraperson badge, or to turn that setting off." />}
      {events?.length === 0 && <Note text="No events yet. An administrator adds them in the web app." />}
      {events?.map((e) => (
        <Panel key={e.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
            <View style={{ flex: 1, gap: 3 }}>
              <H2>{e.name}</H2>
              <Small>{[e.venue, when(e.startsAt)].filter(Boolean).join(' · ')}</Small>
            </View>
            <Pill label={e.captureOpen ? 'Accepting clips' : 'Closed'} tone={e.captureOpen ? 'good' : 'muted'} />
          </View>
          {e.captureOpen && agreed === e.id && (
            <>
              {e.terms ? <P>{e.terms}</P> : null}
              <Small>Clips can be up to {config?.maxClipSeconds ?? 60} seconds. A Reviewer watches every clip before it can be used, and you can withdraw a clip at any time.</Small>
              <Button label="I agree. Open the camera" icon="video" disabled={blocked} onPress={() => onFilm(e)} />
            </>
          )}
          {e.captureOpen && agreed !== e.id && <Button variant="secondary" label="Film at this event" icon="video" disabled={blocked} onPress={() => setAgreed(e.id)} />}
        </Panel>
      ))}
    </ScrollView>
  );
}
