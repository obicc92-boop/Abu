import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, type Song } from '@/api/client';
import { partLevel } from '@/audio/engine';
import { useSongPage } from '@/audio/now-playing';
import { DEMO_SONGS, type DemoSong } from '@/data/demo-songs';
import { barAt, rangeLabel, songBars } from '@/score/bars';
import { ACC_PART, accName, accompanimentEvents, accompanimentOnly, chordNames, KEY_NAMES, mod12, parseSolfa, songChords, songVoices } from '@/solfa';
import { useSession } from '@/state/session';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { AccompanimentRow, AccompanimentSheet } from './accompaniment';
import { CoverArt, type CoverSong } from './cover-art';
import { useFollowLine } from './follow-line';
import { PartMixer, PlayButton, Stepper, ToggleRow } from './player-controls';
import { Button } from './ui';
import { Score, type BarActions } from './score';
import { SingingAdmin, VoicesRow } from './singing';
import { SongActions } from './song-actions';
import { numberedVerses, Verses } from './verses';

/**
 * A song: the player with its score, mixer and transport, or, for a sheet-only
 * song, its sheet and actions. Used by the song page and by Rehearse, which
 * puts its own step-through bar in `banner`. A bar of the score tapped can be
 * played from, played or looped, and, for whoever can edit the song, opened in
 * the song editor at its line (owner's request, 21 November 2026).
 */
export function SongView({ id, banner }: { id: string; banner?: ReactNode }) {
  const styles = useStyles();
  const signedOut = useSession().status === 'signedOut';
  const demo = DEMO_SONGS.find((s) => s.id === id);
  // Every song comes from the library; the demo songs are also built in, so they
  // open instantly and still play with no connection.
  const shared = useQuery({ queryKey: ['song', id], queryFn: () => api.song(id), enabled: !!id, retry: demo ? 0 : 1 });
  const song: DemoSong | undefined = shared.data
    ? {
        id: shared.data.id,
        title: shared.data.title,
        composer: shared.data.composer,
        key: shared.data.doh,
        time: shared.data.time_signature,
        tags: shared.data.tags,
        solfa: shared.data.solfa,
      }
    : demo;

  if (!song) {
    return (
      <SafeAreaView style={styles.page}>
        <TopBar title={shared.isPending ? 'Loading…' : 'Song not found'} subtitle={shared.isPending ? '' : 'It may have been removed, or it isn’t shared with you.'} />
        {/* A group's song opened from a link while signed out: it may be theirs once they sign in. */}
        {!shared.isPending && signedOut ? (
          <View style={styles.body}>
            <Button label="Sign in to see it" onPress={() => router.push({ pathname: '/auth', params: { mode: 'sign-in', back: `/song/${id}` } })} />
          </View>
        ) : null}
      </SafeAreaView>
    );
  }
  if (!song.solfa.trim()) {
    return (
      <SafeAreaView style={styles.page}>
        <TopBar title={song.title} subtitle={[song.composer, 'sheet only'].filter(Boolean).join(' · ')} cover={{ id: song.id, title: song.title, cover: shared.data?.cover_key }} />
        {banner}
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={[styles.hint, { textAlign: 'left', fontSize: 14 }]}>
            Nobody has typed this song in sol-fa yet, so it can’t play. Open the original sheet below, or type the sol-fa if you’re in the group that shared it.
          </Text>
          <SongActions songId={song.id} song={shared.data} />
        </ScrollView>
      </SafeAreaView>
    );
  }
  // A fresh player when the sol-fa itself changes (after an edit), but not when the
  // library's copy of a built-in demo song arrives with the same text: that would
  // stop a song someone has just started.
  return <Player key={`${song.id}-${song.solfa.length}`} song={song} apiSong={shared.data} banner={banner} />;
}

function Player({ song, apiSong, banner }: { song: DemoSong; apiSong?: Song; banner?: ReactNode }) {
  const styles = useStyles();
  const colors = useColors();
  const parsed = useMemo(() => parseSolfa(song.solfa, { time: song.time, key: song.key }), [song.solfa, song.time, song.key]);
  const { group, status, admin } = useSession();
  // The app's own player (src/audio/now-playing.tsx): the song keeps playing when you leave this page, and its
  // plays are counted there.
  const nowSong = useMemo(
    () => ({ id: song.id, title: song.title, composer: song.composer, solfa: song.solfa, key: song.key, parsed, countable: !!apiSong, cover: apiSong?.cover_key ?? null, tags: apiSong?.tags ?? song.tags ?? [] }),
    [song.id, song.title, song.composer, song.solfa, song.key, parsed, apiSong, song.tags],
  );
  const p = useSongPage(nowSong);
  const insets = useSafeAreaInsets();
  // Bars to play from, play or loop; and to edit, for whoever can edit the song (as its Edit button says).
  const mine = useQuery({ queryKey: ['songForMe', song.id], queryFn: () => api.songForMe(song.id), enabled: status === 'signedIn' && !!apiSong });
  const bars = useMemo(() => songBars(parsed), [parsed]);
  const [fromBar, setFromBar] = useState<number | null>(null);
  // Its accompaniment (src/components/accompaniment.tsx): the same fetch the player makes, for where it plays alone;
  // and its sheet's lines, for For the pianist.
  const accData = useQuery({ queryKey: ['accompaniment', song.id], queryFn: () => api.accompaniment(song.id), enabled: !!apiSong, staleTime: 60_000 }).data ?? null;
  const sheetLines = useQuery({ queryKey: ['song-lines', song.id], queryFn: () => api.songLines(song.id), enabled: !!apiSong && !!accData }).data ?? [];
  // Its layers turned on (the Hallelujah's trumpets and timpani): where it plays alone is where they or it play, each
  // stretch named for those heard there.
  const layersOn = useMemo(() => {
    const on = p.accompaniment?.layers ?? [];
    return (accData?.layers ?? []).filter((l) => on.find((x) => x.label === l.label)?.on ?? true);
  }, [accData, p.accompaniment?.layers]);
  const accOnly = useMemo(() => (accData ? accompanimentOnly(parsed, accData, layersOn) : []), [parsed, accData, layersOn]);
  const [accOpen, setAccOpen] = useState(false);
  const barActions: BarActions = {
    canPlay: true,
    playFrom: (beat) => {
      setFromBar(barAt(bars, beat)?.bar ?? null);
      p.playFrom(beat);
    },
    playBar: (from, to, loop) => p.playRange(from, to, { loop }),
    edit: mine.data?.can_edit ? (bar) => router.push({ pathname: '/song-editor', params: { id: song.id, bar: String(bar) } }) : undefined,
  };
  // What's playing, when it's part of the song: "Looping bar 5", "Playing from bar 5".
  // Paused: where, with Stop to go back to the start (Play carries on from there).
  const paused = !p.playing && p.pausedAt !== null;
  const playingPart = p.playing
    ? p.range
      ? rangeLabel(p.range, bars)
      : fromBar && fromBar > 1
        ? `Playing from bar ${fromBar}`
        : null
    : paused
      ? `Paused · bar ${barAt(bars, p.pausedAt ?? 0)?.bar ?? 1}`
      : null;
  const keyName = KEY_NAMES[mod12(song.key + p.transpose)];
  const silent = useMemo(() => Object.fromEntries(parsed.parts.map((part) => [part, partLevel(part, p.mix) === 0])), [parsed, p.mix]);

  // A play of the whole song with its introduction, interludes and verses (the accompaniment's options): where it is.
  const section = p.playing || p.pausedAt !== null ? p.section : null;
  const sectionLabel = useMemo(() => {
    if (!section) return null;
    if (section.kind === 'intro') {
      const inIntro = bars.filter((b) => b.from >= section.from - 1e-6 && b.to <= section.to + 1e-6);
      const at = inIntro.findIndex((b) => p.beat >= b.from - 1e-6 && p.beat < b.to - 1e-6);
      return inIntro.length ? `Introduction · bar ${Math.max(1, at + 1)} of ${inIntro.length}` : 'Introduction';
    }
    if (section.kind === 'interlude') return `Interlude · verse ${section.verse} next`;
    return section.verses > 1 ? `Verse ${section.verse} of ${section.verses}` : null;
  }, [section, bars, p.beat]);
  // The words of the verse being sung (or coming next, in its interlude), after the first: under the score faintly
  // are the first verse's.
  const stanza = useMemo(() => {
    if (!section || section.verse < 2 || section.kind === 'intro') return null;
    return numberedVerses(parsed.extraVerses)[section.verse - 2] ?? null;
  }, [section, parsed.extraVerses]);
  const keysAlone = !!section && section.kind !== 'verse';

  // Chord names over the sol-fa, at the start and middle of each bar where the chord changes, in the key played.
  const chordsOn = !!p.accompaniment?.chords;
  const writtenPlaying = p.accompaniment?.source === 'score';
  const chords = useMemo(() => {
    if (!chordsOn) return null;
    // A tune with a written accompaniment playing: the harmony is the accompaniment's.
    const withAcc =
      accData && accData.source === 'score' && writtenPlaying && parsed.parts.length < 3
        ? { ...parsed, parts: [...parsed.parts, ACC_PART], events: { ...parsed.events, [ACC_PART]: accompanimentEvents(accData) } }
        : parsed;
    const strong = new Set<number>();
    for (const b of bars) {
      strong.add(Math.round(b.from));
      const len = b.to - b.from;
      if (len >= 4 && len % 2 === 0) strong.add(Math.round(b.from + len / 2));
    }
    const at = songChords(withAcc).filter((c) => strong.has(c.beat));
    return chordNames(at, mod12(song.key + p.transpose));
  }, [chordsOn, writtenPlaying, accData, parsed, bars, song.key, p.transpose]);

  // Keep the line being played in view.
  const following = useFollowLine();

  return (
    <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
      <TopBar
        title={song.title}
        // Who sings it, as the library searches it ("Choir", "Tenor solo"): kept with the song, else from its parts.
        subtitle={[song.composer, apiSong?.voices ?? songVoices(parsed.parts, song.tags ?? []), `Doh is ${keyName}`, parsed.meta.time].filter(Boolean).join(' · ')}
        cover={{ id: song.id, title: song.title, cover: apiSong?.cover_key, solfa: song.solfa }}
        playing={p.playing}
      />
      {banner}
      <ScrollView {...following.scroll} contentContainerStyle={styles.body}>
        <Score
          song={parsed}
          activeBeat={keysAlone ? -1 : p.beat}
          silent={silent}
          onActiveLine={following.follow}
          transpose={p.transpose}
          mine={group?.part ? p.mix.mine : null}
          barActions={barActions}
          accompaniment={p.accompaniment?.on && p.accompaniment.source === 'score' && accData ? { label: accName(accData, layersOn), only: accOnly } : null}
          tempo={p.tempo}
          chords={chords}
          // A later verse from the [Verses] block is shown apart (the first verse's words faint); one printed under the
          // notes is sung from its own row there (the rows without it, a refrain's, in ink as they are).
          lyricsFaint={!!stanza}
          verse={section?.verse ?? 1}
        />
        <Verses verses={parsed.extraVerses} ink={colors.ink} muted={colors.muted} />

        <PartMixer parts={parsed.parts} mix={p.mix} onMute={p.toggleMute} onSolo={p.toggleSolo} onMine={p.setMine} />
        {/* What the voices sing: the words (sung with them, when the song has them), the sol-fa names, or the sound chosen. */}
        <VoicesRow words={p.words} />
        {p.accompaniment ? (
          <>
            <AccompanimentRow acc={p.accompaniment} onToggle={p.setAccOn} onOptions={() => setAccOpen(true)} />
            <AccompanimentSheet
              open={accOpen}
              onClose={() => setAccOpen(false)}
              acc={p.accompaniment}
              onInstrument={p.setAccInstrument}
              onStyle={p.setAccStyle}
              onOptions={p.setAccOptions}
              onLevel={p.setAccLevel}
              onLayer={p.setAccLayer}
              alone={p.mix.solo === ACC_PART}
              onAlone={() => p.toggleSolo(ACC_PART)}
              onPianist={
                sheetLines.length
                  ? () => {
                      setAccOpen(false);
                      router.push({ pathname: '/pianist', params: { id: song.id } });
                    }
                  : undefined
              }
            />
          </>
        ) : null}
        {parsed.parts.length > 1 ? (
          <ToggleRow label="Focus my part" hint="(others softer)" value={p.mix.focus} onChange={p.toggleFocus} />
        ) : null}
        <ToggleRow label="Loop the song" value={p.loop} onChange={p.toggleLoop} />

        {p.message ? <Text style={styles.message}>{p.message}</Text> : null}
        {parsed.parts.length > 1 ? <Text style={styles.hint}>Tap a part to mute it. “Mine” sets your part.</Text> : null}
        {admin && apiSong ? <SingingAdmin songId={song.id} /> : null}
        <SongActions songId={song.id} song={apiSong} />
      </ScrollView>

      {stanza ? (
        <View style={styles.stanza} accessibilityLiveRegion="polite" accessibilityLabel={`Verse ${stanza.n}`}>
          <Text style={styles.stanzaN}>{stanza.n}</Text>
          <ScrollView style={styles.stanzaLines} contentContainerStyle={{ paddingRight: 4 }}>
            {stanza.lines.map((l, k) => (
              <Text key={k} style={styles.stanzaLine}>
                {l}
              </Text>
            ))}
          </ScrollView>
        </View>
      ) : null}
      {sectionLabel || playingPart ? (
        <View style={styles.playingPart} accessibilityLiveRegion="polite">
          {sectionLabel ? <View style={[styles.sectionDot, keysAlone && { backgroundColor: colors.accent }]} /> : null}
          <Text style={styles.playingText}>{sectionLabel ? `${paused ? 'Paused · ' : ''}${sectionLabel}` : playingPart}</Text>
          <Pressable onPress={p.stop} accessibilityRole="button" hitSlop={8} style={styles.stopPill}>
            <Text style={styles.stopText}>Stop</Text>
          </Pressable>
        </View>
      ) : null}
      <View style={[styles.transport, { paddingBottom: 10 + insets.bottom }]}>
        <View style={styles.transportSide}>
          <Stepper label="Tempo" value={p.tempo} onStep={p.changeTempo} lessLabel="Slower" moreLabel="Faster" />
        </View>
        <PlayButton
          playing={p.playing}
          onPress={() => {
            if (p.pausedAt === null) setFromBar(null);
            p.togglePlay();
          }}
        />
        <View style={styles.transportSide}>
          <Stepper label="Key (doh)" value={keyName} onStep={p.changeKey} lessLabel="Lower key" moreLabel="Higher key" />
        </View>
      </View>
    </SafeAreaView>
  );
}

function TopBar({ title, subtitle, cover, playing }: { title: string; subtitle: string; cover?: CoverSong; playing?: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.topbar}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        accessibilityRole="button"
        accessibilityLabel="Back"
        style={styles.back}
        hitSlop={8}
      >
        <View style={styles.chevron} />
      </Pressable>
      {/* The song's cover, as a music app's player shows it (colleagues' request, 25 November 2026). */}
      {cover ? <CoverArt song={cover} size={48} radius={11} playing={playing} /> : null}
      <View style={styles.titles}>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        <Text style={styles.subtitle} numberOfLines={2}>
          {subtitle}
        </Text>
      </View>
    </View>
  );
}

const MAX_WIDTH = 560;

const useStyles = makeStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.card },
  topbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 8,
    paddingHorizontal: 16,
    paddingBottom: 10,
    width: '100%',
    maxWidth: MAX_WIDTH,
    alignSelf: 'center',
  },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.sand, alignItems: 'center', justifyContent: 'center' },
  chevron: {
    width: 10,
    height: 10,
    marginLeft: 3,
    borderLeftWidth: 2.5,
    borderBottomWidth: 2.5,
    borderColor: colors.ink,
    transform: [{ rotate: '45deg' }],
  },
  titles: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.heavy, fontSize: 18, lineHeight: 22, color: colors.ink },
  subtitle: { fontFamily: fonts.body, fontSize: 12.5, color: colors.muted },
  body: { paddingHorizontal: 16, paddingBottom: 24, gap: 11, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  message: { fontFamily: fonts.bold, fontSize: 13, color: colors.danger, textAlign: 'center' },
  hint: { fontFamily: fonts.body, fontSize: 12, color: colors.muted, textAlign: 'center' },
  transport: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 8,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.card,
  },
  transportSide: { flex: 1, alignItems: 'center' },
  // Over the transport while part of the song plays: what, and Stop.
  playingPart: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.card,
  },
  playingText: { fontFamily: fonts.bold, fontSize: 13, color: colors.ink },
  stopPill: { borderRadius: 999, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 12, minHeight: 28, justifyContent: 'center' },
  stopText: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.ink },
  sectionDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary, marginRight: -4 },
  // The verse being sung, over the player, as the hymn book has it.
  stanza: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.accentTint,
  },
  stanzaN: { fontFamily: fonts.heavy, fontSize: 15, lineHeight: 21, color: colors.accent },
  stanzaLines: { flex: 1, maxHeight: 112 },
  stanzaLine: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.ink },
}));
