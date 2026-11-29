/**
 * Plays a voice message, or someone singing their part, in a chat (in a browser): play or pause, how far it's got,
 * and how long it is. The file is fetched whole the first time (kept by the service worker, so it plays again
 * without data) and played from memory. One recording plays at a time, and the app's song player stops for it.
 * Phones' own app: voice-player.tsx.
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { useNowPlaying } from '@/audio/now-playing';
import { localAudio } from '@/chat/media';
import { makeStyles } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { clock } from './clock';

let playing: HTMLAudioElement | null = null;

export interface VoicePlayerProps {
  /** A chat's file, or a recording not sent yet (its own address on the phone). */
  mediaKey?: string | null;
  localUri?: string | null;
  durationMs: number;
  ink: string;
  track: string;
  label: string;
}

export function VoicePlayer({ mediaKey, localUri, durationMs, ink, track, label }: VoicePlayerProps) {
  const styles = useStyles();
  const now = useNowPlaying();
  const audio = useRef<HTMLAudioElement | null>(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The recording fetched into memory, let go when the message leaves the screen.
  const fetched = useRef<string | null>(null);
  const loadingNow = useRef(false);
  useEffect(
    () => () => {
      audio.current?.pause();
      if (playing === audio.current) playing = null;
      if (fetched.current) URL.revokeObjectURL(fetched.current);
    },
    [],
  );
  const toggle = async () => {
    // A second tap while it loads would play it twice over.
    if (loadingNow.current) return;
    if (!audio.current) {
      loadingNow.current = true;
      setLoading(true);
      setError(null);
      let url: string;
      try {
        url = localUri ?? (await localAudio(mediaKey ?? ''));
        if (!localUri) fetched.current = url;
      } catch (e) {
        setError(e instanceof Error ? e.message : 'It didn’t load.');
        return;
      } finally {
        loadingNow.current = false;
        setLoading(false);
      }
      const a = new Audio(url);
      a.preload = 'auto';
      a.ontimeupdate = () => setAt(a.currentTime * 1000);
      a.onended = () => {
        setOn(false);
        setAt(0);
      };
      a.onpause = () => setOn(false);
      a.onplay = () => setOn(true);
      audio.current = a;
    }
    const a = audio.current;
    if (on) {
      a.pause();
      return;
    }
    if (playing && playing !== a) playing.pause();
    playing = a;
    if (now.player.playing) now.player.pause();
    void a.play().catch(() => setOn(false));
  };
  const progress = durationMs ? Math.min(1, at / durationMs) : 0;
  return (
    <View style={styles.row}>
      <Pressable onPress={() => void toggle()} accessibilityRole="button" accessibilityLabel={on ? `Pause ${label}` : `Play ${label}`} hitSlop={8} style={[styles.button, { borderColor: ink }]}>
        {loading ? (
          <ActivityIndicator size="small" color={ink} />
        ) : (
        <Svg width={14} height={14} viewBox="0 0 14 14">
          {on ? (
            <>
              <Rect x={2.5} y={2} width={3.2} height={10} rx={1} fill={ink} />
              <Rect x={8.3} y={2} width={3.2} height={10} rx={1} fill={ink} />
            </>
          ) : (
            <Path d="M3.5 1.8v10.4L12 7z" fill={ink} />
          )}
        </Svg>
        )}
      </Pressable>
      <View style={styles.bar}>
        <View style={[styles.track, { backgroundColor: track }]} />
        <View style={[styles.track, { backgroundColor: ink, width: `${progress * 100}%` }]} />
      </View>
      <Text style={[styles.time, { color: ink }]}>{error ? '!' : clock(on || at ? at : durationMs)}</Text>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 200 },
  button: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  bar: { flex: 1, height: 4, justifyContent: 'center' },
  track: { position: 'absolute', left: 0, height: 4, borderRadius: 2, width: '100%' },
  time: { fontFamily: fonts.bold, fontSize: 12, minWidth: 34, textAlign: 'right' },
}));
