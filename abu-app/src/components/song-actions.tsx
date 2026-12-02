/**
 * What you can do with a song: save it to My songs, add it to your group's
 * repertoire (leaders), edit it and see its earlier versions, give it a cover (src/components/cover-sheet.tsx),
 * open the original sheet, share it on WhatsApp, and your own practice ("I know my part"). Practice is private to you.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Switch, Text, View } from 'react-native';

import { api, songLink, type Song } from '@/api/client';
import { useSession } from '@/state/session';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';
import { openSheet } from '@/lib/sheets-cache';

import { SingSheet } from './chat/sing-sheet';
import { CoverSheet } from './cover-sheet';
import { SongChanges } from './song-changes';
import { Body, Button, Card, ErrorText, Kicker } from './ui';

export function SongActions({ songId, song }: { songId: string; song?: Song }) {
  const styles = useStyles();
  const colors = useColors();
  const s = useSession();
  const queryClient = useQueryClient();
  const signedIn = s.status === 'signedIn';
  const mine = useQuery({ queryKey: ['songForMe', songId], queryFn: () => api.songForMe(songId), enabled: signedIn && !!song });
  const choir = s.group && s.group.type !== 'personal' && s.group.status === 'active' ? s.group : null;
  // Singing your part, for your leader to hear (in your choir's chats).
  const [singing, setSinging] = useState(false);
  const inMySongs = !!s.personal && !!mine.data?.in_groups.includes(s.personal.id);
  const inRepertoire = !!choir && !!mine.data?.in_groups.includes(choir.id);
  const [covering, setCovering] = useState(false);
  const [sheetError, setSheetError] = useState(false);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['songForMe', songId] });
    await queryClient.invalidateQueries({ queryKey: ['repertoire'] });
    // Home's "Learn for upcoming" and leaders' readiness totals use your practice.
    await queryClient.invalidateQueries({ queryKey: ['myPractice'] });
    await queryClient.invalidateQueries({ queryKey: ['readiness'] });
  };
  const toggleIn = useMutation({
    mutationFn: ({ groupId, add }: { groupId: string; add: boolean }) => (add ? api.addToRepertoire(groupId, songId) : api.removeFromRepertoire(groupId, songId)),
    onSuccess: refresh,
  });
  const knows = useMutation({ mutationFn: (v: boolean) => api.setKnowsPart(songId, v), onSuccess: refresh });
  // Shown as tapped at once; back as it was, with why, if it didn't save.
  const knowsPart = knows.isPending ? knows.variables : !!mine.data?.knows_part;

  const share = () => {
    const title = song?.title ?? 'this song';
    Linking.openURL(`https://wa.me/?text=${encodeURIComponent(`Learn your part for ${title} on SolfaScores: ${songLink(songId)}`)}`);
  };

  return (
    <>
      {/* Changes to a group's song, waiting for the group's creator (or yours, waiting). */}
      {song && mine.data?.can_edit && song.audience !== 'me' ? <SongChanges song={song} /> : null}
    <Card>
      <View style={styles.row}>
        {signedIn && s.personal && song ? (
          <Button
            small
            kind={inMySongs ? 'primary' : 'ghost'}
            label={inMySongs ? 'In My songs ✓' : 'Save to My songs'}
            onPress={() => toggleIn.mutate({ groupId: s.personal!.id, add: !inMySongs })}
          />
        ) : null}
        {choir?.role === 'leader' && song ? (
          <Button
            small
            kind={inRepertoire ? 'primary' : 'ghost'}
            label={inRepertoire ? 'In our repertoire ✓' : 'Add to our repertoire'}
            onPress={() => toggleIn.mutate({ groupId: choir.id, add: !inRepertoire })}
          />
        ) : null}
        {mine.data?.can_edit ? (
          <Button
            small
            kind="ghost"
            label={mine.data.edits_go_to ? 'Suggest a change' : song?.solfa.trim() ? 'Edit' : 'Type the sol-fa'}
            onPress={() => router.push({ pathname: '/song-editor', params: { id: songId } })}
          />
        ) : null}
        {/* Every save keeps the version before, to look at and bring back (src/app/song-versions.tsx). */}
        {mine.data?.can_edit ? (
          <Button small kind="ghost" label="Earlier versions" onPress={() => router.push({ pathname: '/song-versions', params: { id: songId } })} />
        ) : null}
        {mine.data?.can_edit && song ? <Button small kind="ghost" label={song.cover_key ? 'Change the cover' : 'Add a cover'} onPress={() => setCovering(true)} /> : null}
        {song?.sheet_key ? <Button small kind="ghost" label="Original sheet" onPress={() => void openSheet(songId, song.sheet_type).catch(() => setSheetError(true))} /> : null}
        {signedIn && choir && song ? <Button small kind="ghost" label="🎶 Sing your part" onPress={() => setSinging(true)} /> : null}
        {/* A song only its sharer can see has no one to send the link to. */}
        {song?.audience !== 'me' ? <Button small kind="ghost" label="Share" onPress={share} /> : null}
        {/* A mistake or an idea about this song, for everyone working on SolfaScores to see (src/app/feedback.tsx). */}
        {signedIn ? <Button small kind="ghost" label="Feedback" onPress={() => router.push({ pathname: '/feedback', params: { song: songId } })} /> : null}
      </View>
      {toggleIn.error ? <ErrorText message={toggleIn.error.message} /> : null}
      {sheetError ? <ErrorText message="The sheet didn’t open. It needs a connection the first time." /> : null}
      {choir && song ? (
        <SingSheet
          open={singing}
          onClose={() => setSinging(false)}
          groupId={choir.id}
          myPart={choir.part}
          song={{ id: song.id, title: song.title }}
          onSent={(chatId) => router.push({ pathname: '/chat/[id]', params: { id: chatId } })}
        />
      ) : null}

      {signedIn && song?.solfa.trim() ? (
        <View style={styles.practice}>
          <View style={{ flex: 1 }}>
            <Kicker>Your practice</Kicker>
            <Text style={styles.plays}>
              {mine.data ? (mine.data.plays ? `Played through ${mine.data.plays} ${mine.data.plays === 1 ? 'time' : 'times'}` : 'Not played through yet') : '…'}
            </Text>
          </View>
          <Text style={styles.knowsLabel}>I know my part</Text>
          <Switch
            value={knowsPart}
            onValueChange={(v) => knows.mutate(v)}
            accessibilityLabel="I know my part"
            trackColor={{ false: colors.switchOff, true: colors.ok }}
            thumbColor={colors.onPrimary}
            {...({ activeThumbColor: colors.onPrimary } as object)}
          />
        </View>
      ) : null}
      {knows.error ? <ErrorText message={knows.error.message} /> : null}
      {!signedIn ? <Body muted>Create an account to save songs and keep track of your practice.</Body> : null}
      {song && mine.data?.can_edit ? <CoverSheet open={covering} onClose={() => setCovering(false)} song={song} /> : null}
      {song && (song.group_name || song.shared_by_name || song.audience !== 'everyone' || song.review !== 'approved') ? (
        <Body muted>{[song.group_name || song.shared_by_name ? `Shared by ${song.group_name ?? song.shared_by_name}` : null, seenBy(song, s.profile?.id)].filter(Boolean).join(' · ')}</Body>
      ) : null}
    </Card>
    </>
  );
}

/**
 * Who can see a song, said to the person looking (owner's request, 21 November 2026); nothing for one live for
 * everyone. One shared with everyone waits for an admin, or was said no to with a note (29 November 2026).
 */
function seenBy(song: Song, me: string | undefined): string | null {
  if (song.audience === 'group') return `Only ${song.group_name ?? 'the group'} can see it`;
  if (song.audience === 'me') return song.shared_by === me ? 'Only you can see it' : 'Not shared with everyone';
  const until = song.group_name ? `only ${song.group_name} can see it` : song.shared_by === me ? 'only you can see it' : 'not everyone can see it yet';
  if (song.review === 'pending') return `Waiting for an admin to check it for everyone; until then ${until}`;
  if (song.review === 'declined') return `Not put live for everyone${song.review_note ? ` (the admin said: “${song.review_note}”)` : ''}; ${until}. Change it and save, and an admin checks it again`;
  return null;
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  practice: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10, marginTop: 4 },
  plays: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink, marginTop: 2 },
  knowsLabel: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.ink },
}));
