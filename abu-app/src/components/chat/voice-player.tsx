/**
 * Plays a voice message, or someone singing their part, in a chat: play or pause, how far it's got, and how long it
 * is. One recording plays at a time, and the app's song player stops for it. In the web app (the browser's audio);
 * phones' own app plays them once its builds have a player for them.
 */
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { useNowPlaying } from '@/audio/now-playing';
import { makeStyles } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

let playing: HTMLAudioElement | null = null;

export const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function VoicePlayer({ url, durationMs, ink, track, label }: { url: string; durationMs: number; ink: string; track: string; label: string }) {
  const styles = useStyles();
  const now = useNowPlaying();
  const audio = useRef<HTMLAudioElement | null>(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  useEffect(
    () => () => {
      audio.current?.pause();
      if (playing === audio.current) playing = null;
    },
    [],
  );
  if (Platform.OS !== 'web') return <Text style={[styles.time, { color: ink }]}>Listen in the web app · {clock(durationMs)}</Text>;
  const toggle = () => {
    if (!audio.current) {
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
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={on ? `Pause ${label}` : `Play ${label}`} hitSlop={8} style={[styles.button, { borderColor: ink }]}>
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
      </Pressable>
      <View style={styles.bar}>
        <View style={[styles.track, { backgroundColor: track }]} />
        <View style={[styles.track, { backgroundColor: ink, width: `${progress * 100}%` }]} />
      </View>
      <Text style={[styles.time, { color: ink }]}>{clock(on || at ? at : durationMs)}</Text>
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
