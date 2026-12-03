/**
 * A song sung with its words, on its page (the owner, 3 December 2026; src/audio/sung-words.ts,
 * abu-api/src/domain/singing.ts):
 * - What the voices sing: the words (when the song has them sung), the sol-fa names (doh, ray, me…: the "Sol-fa
 *   names" sound), or the sound chosen in Me. The words are sung at the tempo they were sung at and in the written key:
 *   moved off either, the voices play the sound chosen, with a way back.
 * - For an admin: where the song's singing has got to on the Mac, and putting a recording live or having it sung again
 *   with a note (the owner: "it has to also pass through the admin for each change… anyone that needs improvement
 *   would be maybe re-render again"). A recording waiting for their check is what they hear on the page.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { api, type SingingStatus } from '@/api/client';
import { INSTRUMENTS } from '@/audio/instruments';
import { chooseSound, DEFAULT_SOUND, useChosenSound } from '@/audio/sound-setting';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { Body, Button, Card, Chip, ErrorText, Kicker } from './ui';

/** The player's words, as useSongPlayer gives them (null: the song has none sung). */
export interface WordsState {
  wanted: boolean;
  ready: boolean;
  failed: boolean;
  heard: boolean;
  tempo: number;
  setWanted(yes: boolean): void;
  backToTheirs(): void;
}

/** What the voices sing: the words, the sol-fa names, or the sound chosen. */
export function VoicesRow({ words }: { words: WordsState | null }) {
  const styles = useStyles();
  const sound = useChosenSound();
  const other = sound === 'solfa' ? DEFAULT_SOUND : sound;
  const otherLabel = INSTRUMENTS.find((i) => i.name === other)?.label ?? 'Choir';
  const now = words?.wanted ? 'words' : sound === 'solfa' ? 'names' : 'sound';
  const pick = (to: 'words' | 'names' | 'sound') => {
    if (to === 'words') return words?.setWanted(true);
    words?.setWanted(false);
    if (to === 'names' && sound !== 'solfa') chooseSound('solfa');
    if (to === 'sound' && sound === 'solfa') chooseSound(other);
  };
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.row}>
        <Text style={styles.label}>Voices sing</Text>
        <View style={styles.chips}>
          {words ? <Chip label="The words" on={now === 'words'} onPress={() => pick('words')} /> : null}
          <Chip label="Sol-fa names" on={now === 'names'} onPress={() => pick('names')} />
          <Chip label={otherLabel} on={now === 'sound'} onPress={() => pick('sound')} />
        </View>
      </View>
      {words && now === 'words' ? (
        words.failed ? (
          <Body muted>The singing didn’t download: the voices play the {otherLabel.toLowerCase()} for now.</Body>
        ) : !words.ready ? (
          <Body muted>Getting the singing…</Body>
        ) : !words.heard ? (
          <View style={styles.row}>
            <Body muted style={{ flex: 1 }}>
              The words are sung at tempo {words.tempo}, in the written key: with them changed, the voices play the {otherLabel.toLowerCase()}.
            </Body>
            <Button small kind="ghost" label="Back to them" onPress={words.backToTheirs} />
          </View>
        ) : null
      ) : null}
    </View>
  );
}

const STATUS: Record<SingingStatus, string> = {
  waiting: 'Waiting to be sung',
  singing: 'Being sung now',
  ready: 'Sung: waiting for your check',
  approved: 'Live: everyone hears it',
  failed: 'Couldn’t be sung',
};

/** An admin's card: the song's singing, and what they can do with it. */
export function SingingAdmin({ songId }: { songId: string }) {
  const styles = useStyles();
  const colors = useColors();
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ['singing', songId], queryFn: () => api.songSinging(songId), staleTime: 60_000 });
  const [saying, setSaying] = useState(false);
  const [note, setNote] = useState('');
  const done = async () => {
    setSaying(false);
    setNote('');
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['singing', songId] }), queryClient.invalidateQueries({ queryKey: ['admin-singing'] })]);
  };
  const ask = useMutation({ mutationFn: (why: string | null) => api.askToSing(songId, why), onSuccess: done });
  const approve = useMutation({ mutationFn: () => api.approveSinging(songId), onSuccess: done });
  const job = q.data?.job ?? null;
  if (!q.data) return null;
  const about = !job
    ? 'Not sung yet. The Mac sings it with its words (English only for now); you check it before anyone hears it.'
    : job.status === 'waiting'
      ? `In the queue for the Mac${job.ahead ? `, ${job.ahead} before it` : ', next'}. About 20 minutes a part, sung twice.`
      : job.status === 'singing'
        ? 'The Mac is singing it now: about 20 minutes a part, sung twice.'
        : job.status === 'ready'
          ? 'What plays on this page for you now. Listen to each part (mute the others), then put it live, or have it sung again saying what to do better.'
          : job.status === 'approved'
            ? 'Everyone hears the words sung. It’s sung again (and comes back to you) whenever the music changes.'
            : (job.note ?? 'It couldn’t be sung.');
  return (
    <Card tone="sand" style={{ gap: 10 }}>
      <Kicker>Sung words · {job ? STATUS[job.status] : 'not sung'}</Kicker>
      <Body>{about}</Body>
      {job?.note && job.status !== 'failed' ? <Body muted>“{job.note}”</Body> : null}
      {q.data.live && job?.status !== 'approved' ? <Body muted>Until then, everyone hears the one put live before.</Body> : null}
      {saying ? (
        <View style={{ gap: 8 }}>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="What should be better? e.g. The alto is flat in bar 6"
            placeholderTextColor={colors.placeholder}
            maxLength={300}
            multiline
            accessibilityLabel="What should be better"
            style={[styles.note, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.card }]}
          />
          <View style={styles.chips}>
            <Button small label="Sing it again" busy={ask.isPending} onPress={() => ask.mutate(note.trim() || null)} />
            <Button small kind="ghost" label="Cancel" onPress={() => setSaying(false)} />
          </View>
        </View>
      ) : (
        <View style={styles.chips}>
          {!job ? <Button small label="Sing the words" busy={ask.isPending} onPress={() => ask.mutate(null)} /> : null}
          {job?.status === 'ready' ? <Button small label="Put it live" busy={approve.isPending} onPress={() => approve.mutate()} /> : null}
          {job && (job.status === 'ready' || job.status === 'approved') ? <Button small kind="ghost" label="Sing it again…" onPress={() => setSaying(true)} /> : null}
          {job?.status === 'failed' ? <Button small kind="ghost" label="Try again" busy={ask.isPending} onPress={() => ask.mutate(null)} /> : null}
        </View>
      )}
      {ask.error ? <ErrorText message={ask.error.message} /> : null}
      {approve.error ? <ErrorText message={approve.error.message} /> : null}
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  label: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
  note: { minHeight: 64, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontFamily: fonts.body, fontSize: 15, textAlignVertical: 'top' },
}));
