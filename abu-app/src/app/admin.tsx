/**
 * The admin page (owner's request, 29 November 2026: "the admin can accept or authorize any song published by other
 * users… the admin to be publishing… most of the songs himself… and then can now publish the song live on the app";
 * "the admin should also be able to see the songs which other people also are using"). Only for admins, named by
 * email on the server (ADMIN_EMAILS). Five lists: songs waiting for an admin (Put live, or Say no with a note), your
 * own songs not live yet (Put live), live songs (Take down), songs said no to, and others' songs kept to themselves or
 * their group (to look at only). Each song opens on its own page to read and play it first. Add a song is here too:
 * an admin's song saved for Everyone is live at once.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { api, type AdminChange, type AdminQueue, type AdminSong } from '@/api/client';
import { AddSongSheet } from '@/components/add-song-sheet';
import { CoverArt } from '@/components/cover-art';
import { Body, Button, Card, Chip, ErrorText, Loading, Page, TopBar } from '@/components/ui';
import { sinceText } from '@/lib/dates';
import { KEY_NAMES } from '@/solfa';
import { useSession } from '@/state/session';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

type List = keyof AdminQueue | 'sung';

const LISTS: { key: List; label: string; about: string }[] = [
  {
    key: 'waiting',
    label: 'Waiting',
    about:
      'Shared with everyone. Open one to read and play it, then put it live or say no (with a note they’ll see). A song with its original sheet is checked line by line first.',
  },
  {
    key: 'changes',
    label: 'Changes',
    about: 'Changes to live songs. Everyone sees each song as it was until you put the change live. Open one to compare and play it.',
  },
  { key: 'yours', label: 'Your songs', about: 'Songs you saved for yourself or your group, or took down. Put one live when it’s right.' },
  { key: 'live', label: 'Live', about: 'Everyone on SolfaScores can find and sing these. Take one down if it needs fixing.' },
  { key: 'declined', label: 'Said no', about: 'Not put live: each is still its group’s (or whoever shared it). Changed and saved, it waits here again.' },
  { key: 'kept', label: 'Others’ songs', about: 'Songs people keep to themselves or their group. You can look at them; only they can share them with everyone.' },
  {
    key: 'sung',
    label: 'Sung words',
    about:
      'Songs sung with their words on the Mac. Open one sung and waiting: it plays sung for you (only you, until you put it live). Put it live, or have it sung again saying what to do better. A song is sung again whenever its music changes.',
  },
];

const SUNG_STATUS = { waiting: 'Waiting to be sung', singing: 'Being sung now', ready: 'Sung: waiting for your check', approved: 'Live', failed: 'Couldn’t be sung' } as const;

export default function AdminScreen() {
  const s = useSession();
  const styles = useStyles();
  const colors = useColors();
  const queue = useQuery({ queryKey: ['admin-songs'], queryFn: api.adminSongs, enabled: !!s.admin });
  // Songs sung with their words (src/components/singing.tsx): being sung, waiting, or sung and waiting for a check.
  const sung = useQuery({ queryKey: ['admin-singing'], queryFn: api.singingQueue, enabled: !!s.admin });
  const [list, setList] = useState<List>('waiting');
  const [adding, setAdding] = useState(false);
  if (s.status === 'signedIn' && !s.loadingMe && !s.admin) return <Redirect href="/" />;
  const about = LISTS.find((l) => l.key === list)!;
  const songs = list === 'changes' || list === 'sung' ? [] : (queue.data?.[list] ?? []);
  const changes = list === 'changes' ? (queue.data?.changes ?? []) : [];
  const singing = list === 'sung' ? (sung.data ?? []) : [];
  return (
    <Page>
      <TopBar back title="Admin" subtitle="Songs for everyone" right={<Button small label="Add a song" onPress={() => setAdding(true)} />} />
      <View style={styles.chips}>
        {LISTS.map((l) => (
          // A list the answer lacks (data saved by an older version, before Changes) counts none, never stops the page.
          <Chip
            key={l.key}
            label={`${l.label}${l.key === 'sung' ? (sung.data ? ` · ${sung.data.length}` : '') : queue.data ? ` · ${queue.data[l.key]?.length ?? 0}` : ''}`}
            on={list === l.key}
            onPress={() => setList(l.key)}
          />
        ))}
      </View>
      <Body muted>{about.about}</Body>
      {queue.isPending ? <Loading /> : null}
      {queue.error ? <ErrorText message={queue.error.message} /> : null}
      {queue.data && !songs.length && !changes.length && !singing.length ? (
        <Card tone="sand">
          <Body muted>{list === 'waiting' || list === 'changes' ? 'Nothing is waiting for you.' : list === 'yours' ? 'All your songs are live. Add a song to publish more.' : 'None.'}</Body>
        </Card>
      ) : null}
      {songs.map((song) => (
        <SongRow key={song.id} song={song} list={list} />
      ))}
      {changes.map((change) => (
        <ChangeRow key={change.id} change={change} />
      ))}
      {singing.map((x) => (
        <Card key={x.song_id}>
          <Pressable onPress={() => router.push({ pathname: '/song/[id]', params: { id: x.song_id } })} accessibilityRole="link" style={styles.row}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title} numberOfLines={2}>
                {x.title}
              </Text>
              <Text style={styles.small}>
                {SUNG_STATUS[x.status]} · {sinceText(x.sung_at ?? x.asked_at)}
              </Text>
              {x.note ? <Text style={styles.small}>“{x.note}”</Text> : null}
            </View>
            <Text style={[styles.open, { color: x.status === 'ready' ? colors.link : colors.muted }]}>{x.status === 'ready' ? 'Listen ›' : 'Open ›'}</Text>
          </Pressable>
        </Card>
      ))}
      <AddSongSheet open={adding} onClose={() => setAdding(false)} />
    </Page>
  );
}

/** A change to a live song waiting for an admin: opened on the change's own page (src/app/song-change.tsx). */
function ChangeRow({ change }: { change: AdminChange }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Card style={{ gap: 10 }}>
      <Pressable onPress={() => router.push({ pathname: '/song-change', params: { id: change.id, song: change.song_id } })} accessibilityRole="link" style={styles.row}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title} numberOfLines={2}>
            {change.song_title}
          </Text>
          <Text style={styles.small} numberOfLines={2}>
            Changed by {change.proposed_by_name}
            {change.passed_by_name && change.passed_by_name !== change.proposed_by_name ? ` · ${change.passed_by_name} said yes` : ''} · {sinceText(change.passed_at ?? change.created_at)}
          </Text>
        </View>
        <Text style={[styles.open, { color: colors.link }]}>Look at it ›</Text>
      </Pressable>
    </Card>
  );
}

function SongRow({ song, list }: { song: AdminSong; list: List }) {
  const styles = useStyles();
  const colors = useColors();
  const queryClient = useQueryClient();
  const [saying, setSaying] = useState(false);
  const [note, setNote] = useState('');
  const done = async () => {
    setSaying(false);
    setNote('');
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['admin-songs'] }), queryClient.invalidateQueries({ queryKey: ['me'] }), queryClient.invalidateQueries({ queryKey: ['songs'] }), queryClient.invalidateQueries({ queryKey: ['home'] })]);
  };
  const approve = useMutation({ mutationFn: () => api.approveSong(song.id), onSuccess: done });
  const decline = useMutation({ mutationFn: () => api.declineSong(song.id, note.trim() || null), onSuccess: done });
  const by = song.group_name ?? song.shared_by_name;
  const line = [
    [song.composer, `Doh is ${KEY_NAMES[song.doh] ?? '?'}`, song.time_signature].filter(Boolean).join(' · '),
    [by ? `Shared by ${by}` : null, `${list === 'live' ? 'live' : 'saved'} ${sinceText(list === 'live' && song.reviewed_at ? song.reviewed_at : song.updated_at)}`].filter(Boolean).join(' · '),
  ];
  // A song with its original sheet line by line is checked line by line first (src/app/admin-check.tsx).
  const lined = song.sheet_lines > 0;
  const allChecked = song.lines_checked >= song.sheet_lines;
  const canCheck = lined && (list === 'waiting' || list === 'yours' || list === 'declined');
  // The whole song at once, its sheet beside it, to change anything and publish (src/app/song-editor.tsx, ?check=1).
  const canCheckWhole = list === 'waiting' || list === 'yours' || list === 'declined';
  const canApprove = (list === 'waiting' || list === 'yours' || list === 'declined') && (!lined || allChecked);
  const canDecline = list === 'waiting' || list === 'live';
  const busy = approve.isPending || decline.isPending;
  return (
    <Card style={{ gap: 10 }}>
      <Pressable onPress={() => router.push({ pathname: '/song/[id]', params: { id: song.id } })} accessibilityRole="link" style={styles.row}>
        <CoverArt song={{ id: song.id, title: song.title, cover: song.cover_key }} size={52} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title} numberOfLines={2}>
            {song.title}
          </Text>
          {line.map((l) => (
            <Text key={l} style={styles.small} numberOfLines={1}>
              {l}
            </Text>
          ))}
          {/* An admin's note when saying no; on a song waiting, a note for the admin (what was corrected: the lines to check again). */}
          {song.review_note ? (
            song.review === 'declined' ? (
              <Text style={styles.small}>You said: “{song.review_note}”</Text>
            ) : (
              <Text style={[styles.small, { color: colors.accent }]}>{song.review_note}</Text>
            )
          ) : null}
          {lined && list !== 'live' ? (
            <Text style={[styles.small, allChecked && { color: colors.ok }]}>
              Lines checked against the sheet: {song.lines_checked} of {song.sheet_lines}
            </Text>
          ) : null}
        </View>
        <Text style={[styles.open, { color: colors.link }]}>Open ›</Text>
      </Pressable>
      {saying ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.small}>{list === 'live' ? 'Why is it coming down?' : 'Why not?'} They’ll see this on the song. (Optional.)</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="e.g. Bar 6 of the alto has a wrong note"
            placeholderTextColor={colors.placeholder}
            maxLength={300}
            multiline
            accessibilityLabel="Note for whoever shared it"
            style={[styles.note, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.card }]}
          />
          <View style={styles.actions}>
            <Button small kind="danger" label={list === 'live' ? 'Take it down' : 'Say no'} busy={decline.isPending} onPress={() => decline.mutate()} />
            <Button small kind="ghost" label="Cancel" onPress={() => setSaying(false)} />
          </View>
        </View>
      ) : canApprove || canDecline || canCheck || canCheckWhole ? (
        <View style={styles.actions}>
          {canCheck ? (
            <Button
              small
              kind={allChecked ? 'ghost' : undefined}
              label={allChecked ? 'Look again' : 'Check line by line'}
              onPress={() => router.push({ pathname: '/admin-check', params: { id: song.id } })}
            />
          ) : null}
          {canCheckWhole ? (
            <Button small kind="ghost" label="Check the whole sheet" onPress={() => router.push({ pathname: '/song-editor', params: { id: song.id, check: '1' } })} />
          ) : null}
          {canApprove ? <Button small label="Put live" busy={approve.isPending} disabled={busy} onPress={() => approve.mutate()} /> : null}
          {canDecline ? <Button small kind="ghost" label={list === 'live' ? 'Take down' : 'Say no'} disabled={busy} onPress={() => setSaying(true)} /> : null}
        </View>
      ) : null}
      {approve.error ? <ErrorText message={approve.error.message} /> : null}
      {decline.error ? <ErrorText message={decline.error.message} /> : null}
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontFamily: fonts.heavy, fontSize: 16, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 17, color: colors.muted },
  open: { fontFamily: fonts.bold, fontSize: 13 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: { minHeight: 64, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontFamily: fonts.body, fontSize: 15, textAlignVertical: 'top' },
}));
