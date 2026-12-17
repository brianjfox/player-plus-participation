/** Record or choose a clip, look at it, then submit. Shown full screen over the tabs. */
import { Feather } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, useMicrophonePermissions, type CameraType } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { EventInfo } from '../api';
import { useSession } from '../session';
import { c } from '../theme';
import { useUploads } from '../uploads';
import { Button, Field, H1, H2, Note, P, Small } from '../ui';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export function Capture({ event, onClose, onSubmitted }: { event: EventInfo; onClose: () => void; onSubmitted: () => void }) {
  const [uri, setUri] = useState<string | null>(null);
  return uri ? <Preview event={event} uri={uri} onRetake={() => setUri(null)} onSubmitted={onSubmitted} /> : <Record event={event} onClose={onClose} onClip={setUri} />;
}

function Record({ event, onClose, onClip }: { event: EventInfo; onClose: () => void; onClip: (uri: string) => void }) {
  const insets = useSafeAreaInsets();
  const { config } = useSession();
  const limit = config?.maxClipSeconds ?? 60;
  const [camera, askCamera] = useCameraPermissions();
  const [mic, askMic] = useMicrophonePermissions();
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [facing, setFacing] = useState<CameraType>('back');
  const [error, setError] = useState('');
  const view = useRef<CameraView>(null);

  const pick = async () => {
    setError('');
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], allowsMultipleSelection: false, quality: 1 });
    const asset = r.canceled ? null : r.assets[0];
    if (!asset) return;
    if (asset.duration && asset.duration > limit * 1000 + 1500) return setError(`That video is ${clock(asset.duration / 1000)} long. Clips can be up to ${limit} seconds.`);
    onClip(asset.uri);
  };

  const start = async () => {
    if (!view.current || !ready || recording) return;
    setError('');
    setSeconds(0);
    setRecording(true);
    try {
      // Resolves when stopped, or when the limit is reached.
      const result = await view.current.recordAsync({ maxDuration: limit });
      if (result?.uri) onClip(result.uri);
      else setError('Nothing was recorded. Try again.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recording failed');
    } finally {
      setRecording(false);
    }
  };

  if (!camera || !mic) return <View style={s.fill} />;
  if (!camera.granted || !mic.granted) {
    const denied = (!camera.granted && !camera.canAskAgain) || (!mic.granted && !mic.canAskAgain);
    return (
      <View style={[s.fill, { padding: 20, paddingTop: insets.top + 36, gap: 16 }]}>
        <H1>Camera and microphone</H1>
        <P>Player+ needs both to record a clip with sound. Sound is what lets your clip be lined up with the rest of the show.</P>
        {denied ? (
          <>
            <Note tone="warn" text="Access was turned off for this app. Turn on Camera and Microphone in Settings, then come back." />
            <Button label="Open Settings" onPress={() => void Linking.openSettings()} />
          </>
        ) : (
          <Button label="Allow access" onPress={async () => { if (!camera.granted) await askCamera(); if (!mic.granted) await askMic(); }} />
        )}
        <Button variant="secondary" label="Choose a video instead" icon="image" onPress={() => void pick()} />
        {error ? <Note tone="danger" text={error} /> : null}
        <Button variant="quiet" label="Cancel" onPress={onClose} />
      </View>
    );
  }

  return (
    <View style={s.fill}>
      <CameraView ref={view} style={StyleSheet.absoluteFill} mode="video" facing={facing} videoQuality="1080p" onCameraReady={() => setReady(true)} onRecordingProgress={(e) => setSeconds(e.duration)} onMountError={(e) => setError(e.message)} />
      <View style={[s.top, { paddingTop: insets.top + 8 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close camera" disabled={recording} onPress={onClose} style={[s.round, recording && { opacity: 0.4 }]}>
          <Feather name="x" size={22} color="#fff" />
        </Pressable>
        <View style={[s.badge, recording && { backgroundColor: '#b32947' }]} accessible accessibilityLabel={recording ? `Recording, ${Math.floor(seconds)} of ${limit} seconds` : `${event.name}. Up to ${limit} seconds`}>
          <Text style={s.badgeText}>{recording ? `REC ${clock(seconds)} / ${clock(limit)}` : event.name}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Switch camera" disabled={recording} onPress={() => { setReady(false); setFacing(facing === 'back' ? 'front' : 'back'); }} style={[s.round, recording && { opacity: 0.4 }]}>
          <Feather name="refresh-cw" size={20} color="#fff" />
        </Pressable>
      </View>
      <View style={[s.bottom, { paddingBottom: insets.bottom + 18 }]}>
        {error ? <Note tone="danger" text={error} /> : null}
        <View style={s.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose a video from your library" disabled={recording} onPress={() => void pick()} style={[s.round, recording && { opacity: 0.4 }]}>
            <Feather name="image" size={20} color="#fff" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={recording ? 'Stop recording' : 'Start recording'} accessibilityState={{ disabled: !ready }} disabled={!ready} onPress={() => (recording ? view.current?.stopRecording() : void start())} style={[s.shutter, !ready && { opacity: 0.5 }]}>
            <View style={recording ? s.stop : s.dot} />
          </Pressable>
          <View style={{ width: 48 }} />
        </View>
        <Text style={s.caption}>{recording ? 'Tap to stop' : 'Hold the phone steady and film the stage'}</Text>
      </View>
    </View>
  );
}

function Preview({ event, uri, onRetake, onSubmitted }: { event: EventInfo; uri: string; onRetake: () => void; onSubmitted: () => void }) {
  const insets = useSafeAreaInsets();
  const uploads = useUploads();
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });
  useEffect(() => () => { try { player.pause(); } catch { /* already released */ } }, [player]);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await uploads.submit({ uri, eventId: event.id, eventName: event.name, title: title.trim() });
      onSubmitted();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the clip');
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={s.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24, gap: 16 }} keyboardShouldPersistTaps="handled">
        <H2>Check your clip</H2>
        <VideoView player={player} style={s.video} contentFit="contain" nativeControls accessibilityLabel="Your recorded clip" />
        <Field label="Title (optional)" value={title} onChangeText={setTitle} maxLength={120} placeholder="Bass solo from the balcony" returnKeyType="done" />
        <Small>Sending to {event.name}. A Reviewer watches every clip before a Director, an Editor or a replay can use it. You can withdraw it later from My clips.</Small>
        {error ? <Note tone="danger" text={error} /> : null}
        <Button label="Submit clip" icon="upload" busy={busy} onPress={() => void submit()} />
        <Button variant="secondary" label="Discard and film again" disabled={busy} onPress={onRetake} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: c.bgDeep },
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 20, gap: 12 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  round: { width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(16,13,22,0.6)', alignItems: 'center', justifyContent: 'center' },
  badge: { flexShrink: 1, backgroundColor: 'rgba(16,13,22,0.6)', borderRadius: 99, paddingHorizontal: 14, paddingVertical: 8 },
  badgeText: { color: '#fff', fontWeight: '700', fontSize: 13, fontVariant: ['tabular-nums'] },
  shutter: { width: 78, height: 78, borderRadius: 39, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#ff3b4e' },
  stop: { width: 30, height: 30, borderRadius: 7, backgroundColor: '#ff3b4e' },
  caption: { color: '#fff', textAlign: 'center', fontSize: 13, textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 4 },
  video: { width: '100%', aspectRatio: 3 / 4, backgroundColor: '#000', borderRadius: 14 },
});
