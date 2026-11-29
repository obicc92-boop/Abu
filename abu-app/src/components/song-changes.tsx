/**
 * Changes to a group's song, on its page (the owner, 29 November 2026: "The edit should go through the group creator",
 * for songs live for everyone, then "Yes" for songs kept to the group too; abu-api/src/domain/song-edits.ts). To the group's creator: each change waiting, to open, play and put in
 * or say no to (src/app/song-change.tsx). To whoever made one: that it's waiting (and Take it back), or that it was
 * said no to, with the note.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { api, type Song } from '@/api/client';
import { fmtDate, fmtTime } from '@/lib/dates';
import { andList, differences } from '@/lib/song-diff';
import { makeStyles } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { Body, Button, Card, ErrorText } from './ui';

const when = (iso: string) => `${fmtDate(iso)}, ${fmtTime(iso)}`;

export function SongChanges({ song }: { song: Song }) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const edits = useQuery({ queryKey: ['songEdits', song.id], queryFn: () => api.songEdits(song.id) });
  const withdraw = useMutation({
    mutationFn: (id: string) => api.withdrawSongEdit(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['songEdits', song.id] }),
  });
  const d = edits.data;
  if (!d || (!d.to_approve.length && !d.mine)) return null;
  const mine = d.mine;
  return (
    <Card tone="sand">
      {d.to_approve.length ? (
        <>
          <Text style={styles.title}>{d.to_approve.length === 1 ? 'A change waiting for you' : `${d.to_approve.length} changes waiting for you`}</Text>
          <Body muted>Changes to {song.group_name ?? 'your group'}’s songs wait for you, as its creator, before anyone sees them.</Body>
          {d.to_approve.map((e) => {
            const diff = differences(e, song);
            return (
              <View key={e.id} style={styles.row}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.who}>{e.proposed_by_name}</Text>
                  <Text style={styles.meta}>
                    {diff.length ? `Changed ${andList(diff)}` : 'The same as the song now'} · {when(e.created_at)}
                  </Text>
                </View>
                <Button small label="Look at it" onPress={() => router.push({ pathname: '/song-change', params: { id: e.id, song: song.id } })} />
              </View>
            );
          })}
        </>
      ) : null}
      {mine?.status === 'pending' ? (
        <>
          <Text style={styles.title}>{d.approver ? `Your changes are waiting for ${d.approver}` : 'Your changes are waiting'}</Text>
          <Body muted>
            {d.approver
              ? `Changes to ${song.group_name ?? 'the group'}’s songs are checked before they go in. Until then, everyone sees it as it was.`
              : 'Changes to this song now save straight away. Take these back and edit it again.'}
          </Body>
          <Text style={styles.meta}>Sent {when(mine.created_at)}</Text>
          <Button small kind="ghost" label="Take them back" busy={withdraw.isPending} onPress={() => withdraw.mutate(mine.id)} style={{ alignSelf: 'flex-start' }} />
        </>
      ) : mine?.status === 'declined' ? (
        <>
          <Text style={styles.title}>{mine.reviewed_by_name ?? 'The group’s leader'} said no to your changes</Text>
          {mine.note ? <Text style={styles.note}>“{mine.note}”</Text> : null}
          <Button small kind="ghost" label="OK" busy={withdraw.isPending} onPress={() => withdraw.mutate(mine.id)} style={{ alignSelf: 'flex-start' }} />
        </>
      ) : null}
      {withdraw.error ? <ErrorText message={withdraw.error.message} /> : null}
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  title: { fontFamily: fonts.heavy, fontSize: 15.5, color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  who: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.ink },
  meta: { fontFamily: fonts.body, fontSize: 12.5, color: colors.muted },
  note: { fontFamily: fonts.body, fontSize: 14, color: colors.ink, fontStyle: 'italic' },
}));
