/**
 * The song playing, for the whole app (owner's request, 21 November 2026, from Suno's screens): one player, so a
 * song started on its page keeps playing while you look around, with the bar over the tabs to see it, pause it
 * and get back to it (src/components/mini-player.tsx). A song's page opens its song here (`open`); opening another
 * song starts it afresh. Plays through are counted (privately) here, wherever the listener is by then.
 *
 * Perform has no sound at all: going to Perform stops the song.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { api } from '@/api/client';
import { dayKey } from '@/lib/dates';
import { queuePlay } from '@/lib/outbox';
import type { ParsedSong } from '@/solfa';
import { useSession } from '@/state/session';

import { getAudioContext } from './context';
import { useSongPlayer } from './use-song-player';

export interface NowPlayingSong {
  id: string;
  title: string;
  composer?: string;
  /** The sol-fa as written: the same song opened again (same text and key) carries on where it is. */
  solfa: string;
  key: number;
  parsed: ParsedSong;
  /** A song in the library (not only built in): its plays are counted. */
  countable: boolean;
  /** Its cover picture's key, if it has one (the bar over the tabs shows it). */
  cover?: string | null;
  /** Its tags: the style its accompaniment starts in, when one is made (`suggestedStyle`). */
  tags?: readonly string[];
}

type Player = ReturnType<typeof useSongPlayer>;

interface NowPlaying {
  song: NowPlayingSong | null;
  player: Player;
  open(song: NowPlayingSong): void;
  /** Open the song and play it (a tile's play button). Call it straight from the tap. */
  play(song: NowPlayingSong): void;
  /** Stop, and take the song away (the bar over the tabs goes). */
  close(): void;
}

const NowPlayingContext = createContext<NowPlaying | null>(null);

const same = (a: NowPlayingSong | null, b: NowPlayingSong): a is NowPlayingSong => !!a && a.id === b.id && a.solfa === b.solfa && a.key === b.key;

export function NowPlayingProvider({ children }: { children: ReactNode }) {
  const { status, group, admin } = useSession();
  const [song, setSong] = useState<NowPlayingSong | null>(null);
  // A library song's accompaniment (src/solfa/accompaniment.ts), fetched beside it; none for a song only built in.
  const acc = useQuery({ queryKey: ['accompaniment', song?.id], queryFn: () => api.accompaniment(song!.id), enabled: !!song?.countable, staleTime: 60_000 });
  // Sung with its words (src/audio/sung-words.ts): the recording everyone hears; an admin hears one waiting for
  // their check instead.
  const singing = useQuery({ queryKey: ['singing', song?.id], queryFn: () => api.songSinging(song!.id), enabled: !!song?.countable, staleTime: 60_000 });
  const sung = (admin && singing.data?.job?.status === 'ready' ? singing.data.job.sung : null) ?? singing.data?.live ?? null;
  const player = useSongPlayer(song?.parsed ?? null, song?.key ?? 0, group?.part ?? null, song ? `${song.id}:${song.solfa.length}` : undefined, (song?.countable && acc.data) || null, {
    sung: song?.countable ? sung : null,
    tags: song?.tags ?? null,
  });
  const queryClient = useQueryClient();

  // The same song again carries on (its library copy arriving only updates its name and whether plays count).
  const open = useCallback(
    (next: NowPlayingSong) =>
      setSong((now) => {
        if (!same(now, next)) return next;
        const cover = next.cover === undefined ? now.cover : next.cover;
        const tags = next.tags === undefined || next.tags.join('\n') === now.tags?.join('\n') ? now.tags : next.tags;
        return now.countable === next.countable && now.title === next.title && now.composer === next.composer && now.cover === cover && now.tags === tags
          ? now
          : { ...now, countable: next.countable, title: next.title, composer: next.composer, cover, tags };
      }),
    [],
  );
  const { stop } = player;
  const close = useCallback(() => {
    stop();
    setSong(null);
  }, [stop]);

  // A tile's play button: the sound is let in now, during the tap (browsers allow sound only from a tap), and the
  // song starts as soon as it has loaded; one already open carries on at once.
  const startWhenOpen = useRef<string | null>(null);
  const play = (next: NowPlayingSong) => {
    if (same(song, next)) {
      if (!player.playing) player.togglePlay();
      return;
    }
    void getAudioContext()?.resume().catch(() => {});
    startWhenOpen.current = next.id;
    open(next);
  };
  const { togglePlay } = player;
  useEffect(() => {
    if (!song || startWhenOpen.current !== song.id) return;
    startWhenOpen.current = null;
    togglePlay();
  }, [song, togglePlay]);

  // Perform: no sound, ever.
  const path = usePathname();
  useEffect(() => {
    if (/\/perform$/.test(path) && player.playing) stop();
  }, [path, player.playing, stop]);

  // Each time the song is played through, count it (privately) when signed in.
  const counted = useRef(0);
  useEffect(() => {
    if (player.timesPlayed <= counted.current) {
      counted.current = player.timesPlayed;
      return;
    }
    counted.current = player.timesPlayed;
    if (status !== 'signedIn' || !song?.countable) return;
    const id = song.id;
    const day = dayKey();
    void api
      .recordPlay(id, day)
      .then(() =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: ['songForMe', id] }),
          queryClient.invalidateQueries({ queryKey: ['myPractice'] }),
          queryClient.invalidateQueries({ queryKey: ['readiness'] }),
          // Home's "Back to your songs" and its trending.
          queryClient.invalidateQueries({ queryKey: ['home'] }),
        ]),
      )
      // No connection: keep the play and send it when the phone is back online.
      .catch((e: { status?: number }) => e.status === 0 && queuePlay({ songId: id, day }));
  }, [player.timesPlayed, status, song, queryClient]);

  const value = { song, player, open, play, close };
  return <NowPlayingContext.Provider value={value}>{children}</NowPlayingContext.Provider>;
}

export function useNowPlaying(): NowPlaying {
  const value = useContext(NowPlayingContext);
  if (!value) throw new Error('useNowPlaying needs NowPlayingProvider');
  return value;
}

/**
 * The app's player for one song's page: opens the song (if it isn't the one playing already), and gives its
 * state and controls. Until it's open (the first frame), the song shows as not playing.
 */
export function useSongPage(song: NowPlayingSong): Player {
  const now = useNowPlaying();
  const { open } = now;
  useEffect(() => open(song), [open, song]);
  return same(now.song, song) ? now.player : IDLE;
}

const nothing = () => {};

/** A song not open yet: still, at the start. */
const IDLE: Player = {
  accompaniment: null,
  setAccOn: nothing,
  setAccLevel: nothing,
  setAccInstrument: nothing,
  setAccLayer: nothing,
  setAccStyle: nothing,
  setAccOptions: nothing,
  section: null,
  words: null,
  beat: -1,
  playing: false,
  timesPlayed: 0,
  message: null,
  tempo: 84,
  transpose: 0,
  loop: false,
  mix: { muted: {}, solo: null, mine: null, focus: false },
  pausedAt: null,
  played: false,
  range: null,
  done: 0,
  togglePlay: nothing,
  playFrom: nothing,
  playRange: nothing,
  pause: nothing,
  stop: nothing,
  changeTempo: nothing,
  changeKey: nothing,
  toggleLoop: nothing,
  toggleFocus: nothing,
  toggleMute: nothing,
  toggleSolo: nothing,
  setMine: nothing,
};
