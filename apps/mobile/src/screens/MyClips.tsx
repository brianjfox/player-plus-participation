import { Image } from 'react-native';
import { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { formatBytes, formatDuration, type Clip, type ClipState } from '../api';
import { useSession } from '../session';
import { c, type Tone } from '../theme';
import { useUploads } from '../uploads';
import { Button, H1, H2, Note, Panel, Pill, Progress, Small } from '../ui';

const STATE: Record<ClipState, { label: string; tone: Tone }> = {
  awaiting_review: { label: 'Awaiting human review', tone: 'accent' },
  held: { label: 'Held for review', tone: 'warn' },
  approved: { label: 'Approved', tone: 'good' },
  rejected: { label: 'Rejected', tone: 'danger' },
  withdrawn: { label: 'Withdrawn', tone: 'muted' },
};

export function MyClips() {
  const { api } = useSession();
  const uploads = useUploads();
  const [clips, setClips] = useState<Clip[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setClips((await api!.json<{ clips: Clip[] }>('GET', '/clips?scope=mine')).clips);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your clips');
    }
  }, [api]);
  useEffect(() => void load(), [load, uploads.received]);
  // Thumbnails are made after receipt.
  const preparing = clips?.some((x) => x.processing === 'pending') ?? false;
  useEffect(() => {
    if (!preparing) return;
    const t = setInterval(() => void load(), 3000);
    return () => clearInterval(t);
  }, [preparing, load]);

  const withdraw = (clip: Clip) =>
    Alert.alert('Withdraw this clip?', 'It stops being available to Directors, Editors and replays. This cannot be undone here.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Withdraw', style: 'destructive', onPress: () => void api!.json('POST', `/clips/${clip.id}/withdraw`).then(load, (e) => setError(e.message)) },
    ]);
  const discard = (id: string) =>
    Alert.alert('Discard this clip?', 'The recording is deleted from this phone and is not sent.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => void uploads.discard(id) },
    ]);

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} refreshControl={<RefreshControl tintColor={c.accent} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <H1>My clips</H1>
      {error ? <Note tone="danger" text={error} /> : null}

      {uploads.queue.map((q) => (
        <Panel key={q.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
            <View style={{ flex: 1 }}><H2>{q.title || 'Untitled clip'}</H2></View>
            <Pill label={q.state === 'uploading' ? 'Uploading' : q.state === 'waiting' ? 'Waiting to upload' : 'Not sent yet'} tone={q.state === 'failed' ? 'warn' : 'accent'} />
          </View>
          <Small>{q.eventName} · {formatBytes(q.sizeBytes)} · {Math.round(q.progress * 100)}% sent</Small>
          <Progress value={q.progress} label={`Upload progress for ${q.title || 'untitled clip'}`} />
          {q.error ? <Note tone="warn" text={q.error} /> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {q.state === 'failed' && <Button small variant="secondary" label="Try again" onPress={() => uploads.retry(q.id)} />}
            {q.state !== 'uploading' && <Button small variant="danger" label="Discard" onPress={() => discard(q.id)} />}
          </View>
        </Panel>
      ))}

      {clips?.length === 0 && uploads.queue.length === 0 && <Note text="No clips yet. Choose an event and film something." />}
      {clips?.map((clip) => (
        <Panel key={clip.id} style={{ padding: 0, overflow: 'hidden' }}>
          {clip.hasThumb && api ? (
            <Image accessibilityIgnoresInvertColors source={{ uri: `${api.baseUrl}/api/clips/${clip.id}/thumb`, headers: api.authHeaders }} style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: '#0b0910' }} resizeMode="cover" />
          ) : null}
          <View style={{ padding: 16, paddingTop: clip.hasThumb ? 4 : 16, gap: 10 }}>
            <H2>{clip.title || 'Untitled clip'}</H2>
            <Pill label={STATE[clip.state].label} tone={STATE[clip.state].tone} />
            <Small>{[clip.eventName, formatDuration(clip.durationMs), formatBytes(clip.sizeBytes), new Date(clip.createdAt).toLocaleDateString()].filter(Boolean).join(' · ')}</Small>
            {clip.reviewReason && clip.state !== 'approved' ? <Note tone={clip.state === 'rejected' ? 'danger' : 'warn'} text={`Reviewer’s note: ${clip.reviewReason}`} /> : null}
            {clip.state !== 'withdrawn' && clip.state !== 'rejected' && <Button small variant="danger" label="Withdraw" onPress={() => withdraw(clip)} />}
          </View>
        </Panel>
      ))}
    </ScrollView>
  );
}
