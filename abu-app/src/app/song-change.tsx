/**
 * A change waiting for approval (the owner, 29 November 2026: "The edit should go through the group creator";
 * abu-api/src/domain/song-edits.ts). Opened by the group's creator from the song's page or their To do: who changed
 * what, the changed song's score to play (or the song as it is now, to compare), and Put it in (kept as an earlier
 * version, so it can be undone) or Say no, with a note the writer sees.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api, type Song, type SongEdit } from '@/api/client';
import { useNowPlaying } from '@/audio/now-playing';
import { useSongPlayer } from '@/audio/use-song-player';
import { PlayButton } from '@/components/player-controls';
import { Score, type BarActions } from '@/components/score';
import { Body, Button, Card, Chip, ErrorText, Loading, Page, TopBar } from '@/components/ui';
import { fmtDate, fmtTime } from '@/lib/dates';
import { andList, differences } from '@/lib/song-diff';
import { barAt, rangeLabel, songBars } from '@/score/bars';
import { KEY_NAMES, parseSolfa } from '@/solfa';
import { useSession } from '@/state/session';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

const when = (iso: string) => `${fmtDate(iso)}, ${fmtTime(iso)}`;

export default function SongChangeScreen() {
  const { id, song: songId } = useLocalSearchParams<{ id: string; song: string }>();
  const { status } = useSession();
  const song = useQuery({ queryKey: ['song', songId], queryFn: () => api.song(songId!), enabled: !!songId });
  const edits = useQuery({ queryKey: ['songEdits', songId], queryFn: () => api.songEdits(songId!), enabled: !!songId && status === 'signedIn' });
  if (status === 'signedOut') return <Redirect href={{ pathname: '/auth', params: { mode: 'sign-in' } }} />;
  const edit = edits.data?.to_approve.find((e) => e.id === id);
  const error = song.error ?? edits.error;
  if (!song.data || !edits.data || !edit) {
    return (
      <Page>
        <TopBar back title="A change to the song" />
        {error ? <ErrorText message={error.message} /> : edits.data && song.data ? <Body muted>This change has been put in or said no to already.</Body> : <Loading />}
      </Page>
    );
  }
  return <Change song={song.data} edit={edit} />;
}

function Change({ song, edit }: { song: Song; edit: SongEdit }) {
  const styles = useStyles();
  const { admin } = useSession();
  // A change to a song live for everyone goes live only through an admin: the group's creator's yes passes it on.
  const live = song.audience === 'everyone' && song.review === 'approved';
  const passesOn = live && !admin && edit.stage === 'creator';
  const colors = useColors();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const app = useNowPlaying();
  // Their change, or the song as it is now, to compare.
  const [showing, setShowing] = useState<'change' | 'now'>('change');
  const shown = showing === 'change' ? edit : song;
  const parsed = useMemo(() => (shown.solfa.trim() ? parseSolfa(shown.solfa, { time: shown.time_signature, key: shown.doh }) : null), [shown]);
  const player = useSongPlayer(parsed, shown.doh);
  const bars = useMemo(() => (parsed ? songBars(parsed) : []), [parsed]);
  const [saying, setSaying] = useState(false);
  const [note, setNote] = useState('');
  const diff = differences(edit, song);

  const quietApp = () => {
    if (app.player.playing) app.player.stop();
  };
  const barActions: BarActions = {
    canPlay: !!parsed,
    playFrom: (beat) => {
      quietApp();
      player.playFrom(beat);
    },
    playBar: (from, to, loop) => {
      quietApp();
      player.playRange(from, to, { loop });
    },
  };
  const barNow = barAt(bars, Math.max(0, player.beat))?.bar ?? 1;
  const nowPlaying = player.playing ? (player.range ? rangeLabel(player.range, bars) : `Bar ${barNow} of ${bars.length}`) : player.pausedAt !== null ? `Paused · bar ${barNow}` : null;

  const done = async () => {
    player.stop();
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['songEdits', song.id] }),
      queryClient.invalidateQueries({ queryKey: ['todo'] }),
    ]);
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/song/[id]', params: { id: song.id } });
  };
  const approve = useMutation({
    mutationFn: () => api.approveSongEdit(edit.id),
    onSuccess: async (saved) => {
      queryClient.setQueryData(['song', song.id], saved);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['songVersions', song.id] }),
        queryClient.invalidateQueries({ queryKey: ['songs'] }),
        queryClient.invalidateQueries({ queryKey: ['home'] }),
      ]);
      await done();
    },
  });
  const decline = useMutation({ mutationFn: () => api.declineSongEdit(edit.id, note.trim()), onSuccess: done });

  const footer = parsed ? (
    <View style={[styles.transport, { paddingBottom: 8 + insets.bottom }]}>
      <PlayButton
        playing={player.playing}
        onPress={() => {
          quietApp();
          player.togglePlay();
        }}
        size={56}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.now} numberOfLines={1} accessibilityLiveRegion="polite">
          {nowPlaying ?? (showing === 'change' ? 'Play their change' : 'Play the song as it is now')}
        </Text>
      </View>
      {nowPlaying ? (
        <Pressable onPress={player.stop} accessibilityRole="button" hitSlop={8} style={styles.stopPill}>
          <Text style={styles.stopText}>Stop</Text>
        </Pressable>
      ) : null}
    </View>
  ) : undefined;

  return (
    <Page footer={footer}>
      <TopBar back title="A change to the song" subtitle={song.title} />
      <Card>
        <Text style={styles.who}>{edit.proposed_by_name}</Text>
        <Text style={styles.meta}>
          {diff.length ? `Changed ${andList(diff)}` : 'The same as the song now'} · {when(edit.created_at)}
        </Text>
        {edit.title !== song.title || edit.composer !== song.composer || edit.doh !== song.doh || edit.time_signature !== song.time_signature ? (
          <Text style={styles.details}>
            Now: {[song.title, song.composer, `Doh is ${KEY_NAMES[song.doh]}`, song.time_signature].filter(Boolean).join(' · ')}
            {'\n'}Their change: {[edit.title, edit.composer, `Doh is ${KEY_NAMES[edit.doh]}`, edit.time_signature].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
        {JSON.stringify(edit.tags) !== JSON.stringify(song.tags) ? <Text style={styles.meta}>Tags: {edit.tags.join(', ') || 'none'}</Text> : null}
      </Card>

      <View style={styles.chips}>
        <Chip
          label="Their change"
          on={showing === 'change'}
          onPress={() => {
            player.stop();
            setShowing('change');
          }}
        />
        <Chip
          label="As it is now"
          on={showing === 'now'}
          onPress={() => {
            player.stop();
            setShowing('now');
          }}
        />
      </View>
      {parsed ? <Score song={parsed} activeBeat={player.beat} barActions={barActions} flagProblems /> : <Body muted>No music written in.</Body>}

      {saying ? (
        <Card>
          <Text style={styles.details}>Say no to {edit.proposed_by_name.split(' ')[0]}’s change? The song stays as it is.</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            maxLength={300}
            multiline
            placeholder="Why (optional), e.g. Bar 6 was right as it was"
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="Why (optional)"
            style={styles.input}
          />
          <View style={styles.chips}>
            <Button small kind="danger" label="Say no" busy={decline.isPending} onPress={() => decline.mutate()} />
            <Button small kind="ghost" label="Cancel" onPress={() => setSaying(false)} />
          </View>
          {decline.error ? <ErrorText message={decline.error.message} /> : null}
        </Card>
      ) : (
        <View style={styles.chips}>
          <Button label={passesOn ? 'Say yes' : live ? 'Put it live' : 'Put it in'} busy={approve.isPending} onPress={() => approve.mutate()} />
          <Button kind="ghost" label="Say no" onPress={() => setSaying(true)} />
        </View>
      )}
      {edit.stage === 'admin' && edit.passed_by_name ? <Body muted>{edit.passed_by_name} said yes to it.</Body> : null}
      <Body muted>
        {passesOn
          ? 'Said yes, it goes to an admin, who puts it live. Until then everyone sees the song as it is now.'
          : `Put in, it’s saved as ${edit.proposed_by_name.split(' ')[0]}’s change, and the song as it is now is kept in Earlier versions, so it can be brought back.`}
      </Body>
      {approve.error ? <ErrorText message={approve.error.message} /> : null}
    </Page>
  );
}

const useStyles = makeStyles((colors) => ({
  who: { fontFamily: fonts.heavy, fontSize: 16, color: colors.ink },
  meta: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  details: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.ink, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { minHeight: 64, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 10, fontFamily: fonts.body, fontSize: 15, color: colors.ink, textAlignVertical: 'top' },
  transport: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 8, paddingHorizontal: 16, backgroundColor: colors.card },
  now: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
  stopPill: { borderRadius: 999, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 12, minHeight: 28, justifyContent: 'center' },
  stopText: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.ink },
}));
