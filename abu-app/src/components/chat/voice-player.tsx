/**
 * Plays a voice message, or someone singing their part, in phones' own app (Android and iOS builds): the file is
 * downloaded once into the app's cache (src/chat/media.ts) and played from there with expo-audio, so it plays again
 * without data. One recording plays at a time, and the app's song player stops for it. Browsers: voice-player.web.tsx.
 */
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { useNowPlaying } from '@/audio/now-playing';
import { localAudio } from '@/chat/media';
import { makeStyles } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { clock } from './clock';

let playing: AudioPlayer | null = null;

export interface VoicePlayerProps {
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
  const player = useRef<AudioPlayer | null>(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(
    () => () => {
      if (playing === player.current) playing = null;
      player.current?.remove();
    },
    [],
  );
  const loadingNow = useRef(false);
  const toggle = async () => {
    // A second tap while it downloads would make two players.
    if (loadingNow.current) return;
    if (!player.current) {
      loadingNow.current = true;
      setLoading(true);
      setError(null);
      try {
        const uri = localUri ?? (await localAudio(mediaKey ?? ''));
        const p = createAudioPlayer(uri, { updateInterval: 200 });
        p.addListener('playbackStatusUpdate', (s) => {
          setAt(s.currentTime * 1000);
          setOn(s.playing);
          if (s.didJustFinish) {
            void p.seekTo(0);
            setOn(false);
            setAt(0);
          }
        });
        player.current = p;
      } catch (e) {
        setError(e instanceof Error ? e.message : 'It didn’t load.');
        return;
      } finally {
        loadingNow.current = false;
        setLoading(false);
      }
    }
    const p = player.current;
    if (on) {
      p.pause();
      return;
    }
    if (playing && playing !== p) playing.pause();
    playing = p;
    if (now.player.playing) now.player.pause();
    await setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    p.play();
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
