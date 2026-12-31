import { tr } from '../../lib/i18n.ts';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/icons';
import { Button, useToast } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { formatTime, tooFar } from '@/lib/jobs';
import { useWorker } from '@/lib/session';
import { c } from '@/lib/theme';
import type { Job } from '@/lib/types';

type Here = { lat: number; lon: number; accuracy: number };
type Place = { step: 'looking' } | { step: 'blocked' } | { step: 'failed' } | { step: 'far' } | { step: 'ok'; here: Here };

async function locate(): Promise<Here> {
  const limit = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 15_000));
  const { coords } = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), limit]);
  return { lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy ?? 0 };
}

export default function PhotoScreen() {
  const { taskId, jobId } = useLocalSearchParams<{ taskId: string; jobId: string }>();
  const me = useWorker();
  const toast = useToast();
  const { top, bottom } = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const [permission, askCamera] = useCameraPermissions();
  const [job, setJob] = useState<Job | null>(null);
  const [place, setPlace] = useState<Place>({ step: 'looking' });
  const [ready, setReady] = useState(false);
  const [shot, setShot] = useState<{ uri: string; takenAt: Date } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const uploaded = useRef(false);
  const task = job?.sections.flatMap((x) => x.tasks).find((x) => x.id === taskId);

  const check = useCallback(async () => {
    setPlace({ step: 'looking' });
    try {
      const loaded = await api.job(jobId);
      setJob(loaded);
      const allowed = await Location.requestForegroundPermissionsAsync();
      if (!allowed.granted) return setPlace({ step: 'blocked' });
      const here = await locate();
      setPlace(tooFar(loaded, here) ? { step: 'far' } : { step: 'ok', here });
    } catch {
      setPlace({ step: 'failed' });
    }
  }, [jobId]);
  useEffect(() => void check(), [check]);

  async function snap() {
    setBusy(true);
    try {
      const picture = await camera.current?.takePictureAsync({ quality: 0.7 });
      if (picture) setShot({ uri: picture.uri, takenAt: new Date() });
    } catch {
      toast(tr('The photo didn’t work. Try again.'));
    }
    setBusy(false);
  }

  async function use() {
    if (!shot || place.step !== 'ok') return;
    setBusy(true);
    setError('');
    try {
      // On weak signal the photo can arrive but its reply get lost, so a retry looks before sending it again.
      if (error && !uploaded.current) {
        const tasks = (await api.job(jobId)).sections.flatMap((x) => x.tasks);
        const sent = tasks.find((x) => x.id === taskId)?.photos.some((x) => x.photoTakenAt && Math.abs(Date.parse(x.photoTakenAt) - shot.takenAt.getTime()) < 1000);
        uploaded.current = !!sent;
      }
      if (!uploaded.current) {
        await api.uploadPhoto({ taskId, uri: shot.uri, ...place.here, takenAt: shot.takenAt.toISOString(), note: note.trim() });
        uploaded.current = true;
      }
      if (!task?.completed) await api.setTask(taskId, true);
      router.back();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'OUTSIDE_GEOFENCE') {
        setShot(null);
        setPlace({ step: 'far' });
      } else {
        setError((e as Error).message);
      }
      setBusy(false);
    }
  }

  const title = task?.description ?? tr('Photo');

  if (shot) {
    return (
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.camera }}>
        <View style={{ flex: 1, paddingTop: top + 16, paddingBottom: bottom + 16, paddingHorizontal: 16, gap: 16 }}>
          <Text accessibilityRole="header" style={s.title}>{title}</Text>
          <View style={s.frame}>
            <Image source={{ uri: shot.uri }} resizeMode="cover" accessibilityLabel={tr('The photo you took')} style={StyleSheet.absoluteFill} />
            <View style={s.stamp}>
              <Text style={s.stampText}>{me.firstName} {me.lastName}, {formatTime(shot.takenAt)}</Text>
              <Text style={s.stampText}>{job?.address}</Text>
            </View>
          </View>
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 15, lineHeight: 20, color: c.onDark }}>{tr('Note for the office, if you need one')}</Text>
            <TextInput accessibilityLabel={tr('Note for the office')} value={note} onChangeText={setNote} editable={!busy && !uploaded.current} returnKeyType="done" style={s.input} />
          </View>
          {error ? <Text accessibilityRole="alert" style={{ fontSize: 16, lineHeight: 22, color: '#ffffff' }}>{error}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button kind="onDarkQuiet" label={tr('Retake')} style={{ flex: 1 }} disabled={busy || uploaded.current} onPress={() => { setShot(null); setReady(false); setError(''); }} />
            <Button kind="onDark" label={error ? tr('Try again') : tr('Use photo')} style={{ flex: 1 }} busy={busy} onPress={use} />
          </View>
        </View>
      </KeyboardAvoidingView>
    );
  }

  const live = place.step === 'ok' && permission?.granted;
  return (
    <View style={{ flex: 1, backgroundColor: c.camera, paddingTop: top, paddingBottom: bottom + 16 }}>
      <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingRight: 16 }}>
          <Text style={{ fontSize: 17, color: c.onDark }}>{tr('Cancel')}</Text>
        </Pressable>
        <Text accessibilityRole="header" style={s.title}>{title}</Text>
      </View>
      <View style={{ flex: 1, backgroundColor: c.heading, justifyContent: 'center' }}>
        {live ? <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" onCameraReady={() => setReady(true)} /> : (
          <Blocked place={place} job={job} cameraAsked={permission?.canAskAgain === false} cameraNeeded={place.step === 'ok'} onCheck={check} onCamera={askCamera} />
        )}
      </View>
      {live ? (
        <View style={{ alignItems: 'center', gap: 18, paddingTop: 18, paddingHorizontal: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="pin" color="#ffffff" size={20} />
            <Text style={{ flexShrink: 1, fontSize: 16, lineHeight: 22, color: '#ffffff' }}>
              {job?.latitude == null ? job?.address : tr('You’re at {address}', { address: job.address })}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button" accessibilityLabel={tr('Take photo')} disabled={!ready || busy} onPress={snap}
            style={({ pressed }) => [s.shutter, { opacity: !ready || busy || pressed ? 0.6 : 1 }]}
          />
        </View>
      ) : null}
    </View>
  );
}

/** Everything that can stand between the worker and the camera, each with its way out. */
function Blocked({ place, job, cameraNeeded, cameraAsked, onCheck, onCamera }: {
  place: Place; job: Job | null; cameraNeeded: boolean; cameraAsked: boolean; onCheck: () => void; onCamera: () => void;
}) {
  const settings = Platform.OS === 'web' ? null : <Button kind="onDark" label={tr('Open Settings')} onPress={() => Linking.openSettings()} />;
  if (place.step === 'looking') {
    return <View style={{ gap: 14 }}><ActivityIndicator color="#ffffff" /><Text style={[s.explain, { textAlign: 'center' }]}>{tr('Checking that you’re at the job')}</Text></View>;
  }
  if (place.step === 'far') {
    return (
      <Explain title={tr('You’re too far from the job to take this photo')} text={tr('Photos only work within about 500 feet of {place}. Move closer, then check again.', { place: job?.address ?? tr('the job') })}>
        <Button kind="onDark" label={tr('Check my location again')} onPress={onCheck} />
      </Explain>
    );
  }
  if (place.step === 'blocked') {
    return (
      <Explain title={tr('Indigo needs your location for photos')} text={tr('It shows the office that the photo was taken at the job. Turn on Location for Indigo in Settings, then check again.')}>
        {settings}<Button kind="onDarkQuiet" label={tr('Check again')} onPress={onCheck} />
      </Explain>
    );
  }
  if (place.step === 'failed') {
    return (
      <Explain title={tr('Your location didn’t come through')} text={tr('Check your signal, or step near a window or outside, then try again.')}>
        <Button kind="onDark" label={tr('Try again')} onPress={onCheck} />
      </Explain>
    );
  }
  if (!cameraNeeded) return null;
  return cameraAsked ? (
    <Explain title={tr('Indigo can’t use the camera')} text={tr('Turn on Camera for Indigo in Settings.')}>{settings}</Explain>
  ) : (
    <Explain title={tr('This task needs a photo')} text={tr('Indigo will ask to use your camera.')}><Button kind="onDark" label={tr('Continue')} onPress={onCamera} /></Explain>
  );
}

function Explain({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <View style={{ paddingHorizontal: 28, gap: 20 }}>
      <Text style={{ fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.3, color: '#ffffff' }}>{title}</Text>
      <Text style={s.explain}>{text}</Text>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: '#ffffff' },
  frame: { flex: 1, borderRadius: 16, overflow: 'hidden', backgroundColor: c.heading },
  stamp: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: c.heading, paddingVertical: 12, paddingHorizontal: 14 },
  stampText: { fontSize: 15, lineHeight: 21, color: '#ffffff' },
  input: { minHeight: 50, borderWidth: 1, borderColor: c.primary, borderRadius: 12, paddingHorizontal: 14, fontSize: 17, backgroundColor: c.heading, color: '#ffffff' },
  shutter: { width: 78, height: 78, borderRadius: 39, borderWidth: 5, borderColor: c.ring, backgroundColor: '#ffffff' },
  explain: { fontSize: 17, lineHeight: 25, color: c.onDark },
});
