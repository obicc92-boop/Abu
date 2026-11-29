/**
 * Singing your part, for your leader to hear (owner's request, 29 November 2026: "sending someone singing their part
 * and posting it inside the app"): the song (chosen here from the group's repertoire or the library, unless it came
 * from the song's page), where it goes (your part's chat first, or the group chat, or a leader directly), then
 * record, listen back, and send with a word if you like ("Is bar 3 right?").
 */
import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { api, type ChatSummary } from '@/api/client';
import { BottomSheet } from '@/components/bottom-sheet';
import { Button, Chip, ErrorText } from '@/components/ui';
import { canRecord, MAX_RECORDING_MS, startRecording, type Recorder, type Recording } from '@/chat/recorder';
import { partName } from '@/solfa';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { MicIcon } from './composer';
import { clock, VoicePlayer } from './voice-player';

export function SingSheet({
  open,
  onClose,
  groupId,
  myPart,
  chatId: givenChat,
  song: givenSong,
  onSent,
}: {
  open: boolean;
  onClose(): void;
  groupId: string;
  myPart: string | null;
  chatId?: string;
  song?: { id: string; title: string };
  onSent?(chatId: string): void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const [song, setSong] = useState(givenSong ?? null);
  const [picked, setChat] = useState<string | null>(givenChat ?? null);
  const [q, setQ] = useState('');
  const query = useDeferredValue(q.trim());
  const [recorder, setRecorder] = useState<Recorder | null>(null);
  const [take, setTake] = useState<(Recording & { url: string }) | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const repertoire = useQuery({ queryKey: ['repertoire', groupId], queryFn: () => api.repertoire(groupId), enabled: open && !givenSong });
  const found = useQuery({ queryKey: ['songs', query, null, false], queryFn: () => api.songs({ query }), enabled: open && !givenSong && !!query });
  const chats = useQuery({ queryKey: ['chats', groupId], queryFn: () => api.chats(groupId), enabled: open && !givenChat });

  // Your part's chat, unless another was chosen.
  const chat = picked ?? (chats.data?.find((c) => c.kind === 'part' && c.part === myPart) ?? chats.data?.find((c) => c.kind === 'group'))?.id ?? null;
  useEffect(() => {
    if (!recorder) return;
    const t = setInterval(() => setElapsed(Date.now() - recorder.startedAt), 200);
    return () => clearInterval(t);
  }, [recorder]);
  // Closed: a recording in progress is thrown away.
  const close = () => {
    recorder?.cancel();
    setRecorder(null);
    onClose();
  };

  const start = async () => {
    setError(null);
    try {
      const r = await startRecording(() => void stop(r));
      setTake(null);
      setElapsed(0);
      setRecorder(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recording didn’t start.');
    }
  };
  async function stop(r: Recorder | null = recorder) {
    if (!r) return;
    setRecorder(null);
    try {
      const rec = await r.stop();
      setTake({ ...rec, url: URL.createObjectURL(rec.blob) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nothing was recorded.');
    }
  }
  const send = async () => {
    if (!take || !song || !chat) return;
    setBusy(true);
    setError(null);
    try {
      const up = await api.uploadChatMedia(chat, take.blob, take.type);
      await api.sendMessage(chat, { kind: 'singing', media_key: up.key, media_type: take.type, duration_ms: take.durationMs, song_id: song.id, part: myPart ?? undefined, body: note.trim() });
      setTake(null);
      setNote('');
      onSent?.(chat);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'It didn’t send. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const songs = query ? (found.data ?? []) : (repertoire.data ?? []);
  const chatName = (c: ChatSummary) => (c.kind === 'group' ? `${c.name} (everyone)` : c.kind === 'part' ? `${partName(c.part ?? '')} chat` : c.name);
  return (
    <BottomSheet open={open} onClose={close} title="Sing your part" subtitle={myPart ? `${partName(myPart)}, for your leader to hear` : 'For your leader to hear'}>
      <View style={{ gap: 12 }}>
        {!givenSong ? (
          song ? (
            <View style={styles.chosen}>
              <Text style={styles.chosenText} numberOfLines={1}>
                🎶 {song.title}
              </Text>
              <Button small kind="ghost" label="Change" onPress={() => setSong(null)} />
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              <Text style={styles.label}>Which song?</Text>
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="Search the library"
                placeholderTextColor={colors.placeholder}
                accessibilityLabel="Search for the song"
                style={[styles.search, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.card }]}
              />
              {!query && repertoire.data?.length ? <Text style={styles.hint}>Your repertoire</Text> : null}
              {songs.slice(0, 8).map((s) => (
                <Pressable key={s.id} onPress={() => setSong({ id: s.id, title: s.title })} accessibilityRole="button" style={[styles.songRow, { borderColor: colors.line }]}>
                  <Text style={styles.songTitle} numberOfLines={1}>
                    {s.title}
                  </Text>
                  {s.composer ? (
                    <Text style={styles.hint} numberOfLines={1}>
                      {s.composer}
                    </Text>
                  ) : null}
                </Pressable>
              ))}
              {query && found.data && !found.data.length ? <Text style={styles.hint}>No song found.</Text> : null}
            </View>
          )
        ) : null}
        {!givenChat && song ? (
          <View style={{ gap: 6 }}>
            <Text style={styles.label}>Send it to</Text>
            <View style={styles.wrap}>
              {(chats.data ?? []).map((c) => (
                <Chip key={c.id} label={chatName(c)} on={chat === c.id} onPress={() => setChat(c.id)} />
              ))}
            </View>
          </View>
        ) : null}
        {song ? (
          !canRecord() ? (
            <Text style={styles.hint}>Recording works in the web app: open solfascores.com in Chrome, or Safari on an iPhone.</Text>
          ) : recorder ? (
            <View style={styles.recordRow} accessibilityLiveRegion="polite">
              <View style={[styles.dot, { backgroundColor: colors.danger }]} />
              <Text style={styles.clock}>
                {clock(elapsed)} <Text style={styles.hint}>/ {clock(MAX_RECORDING_MS)}</Text>
              </Text>
              <View style={{ flex: 1 }} />
              <Button small label="Stop" onPress={() => void stop()} />
            </View>
          ) : take ? (
            <View style={{ gap: 10 }}>
              <View style={[styles.take, { backgroundColor: colors.board }]}>
                <VoicePlayer url={take.url} durationMs={take.durationMs} ink={colors.ink} track={colors.line} label="your recording" />
              </View>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Add a word (optional): “Is bar 3 right?”"
                placeholderTextColor={colors.placeholder}
                maxLength={500}
                accessibilityLabel="A word with it"
                style={[styles.search, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.card }]}
              />
              <View style={styles.wrap}>
                <Button label={busy ? 'Sending…' : 'Send'} busy={busy} disabled={!chat} onPress={() => void send()} />
                <Button kind="ghost" label="Record again" onPress={() => void start()} />
              </View>
            </View>
          ) : (
            <Pressable onPress={() => void start()} accessibilityRole="button" style={[styles.big, { backgroundColor: colors.primary }]}>
              <MicIcon color={colors.onPrimary} size={22} />
              <Text style={[styles.bigText, { color: colors.onPrimary }]}>Record</Text>
            </Pressable>
          )
        ) : null}
        {error ? <ErrorText message={error} /> : null}
      </View>
    </BottomSheet>
  );
}

const useStyles = makeStyles((colors) => ({
  label: { fontFamily: fonts.heavy, fontSize: 13, color: colors.ink },
  hint: { fontFamily: fonts.body, fontSize: 12.5, color: colors.muted },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  search: { minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontFamily: fonts.body, fontSize: 15 },
  songRow: { borderBottomWidth: 1, paddingVertical: 9 },
  songTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  chosen: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chosenText: { flex: 1, fontFamily: fonts.heavy, fontSize: 15.5, color: colors.ink },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  clock: { fontFamily: fonts.heavy, fontSize: 17, color: colors.ink },
  take: { borderRadius: 14, padding: 12 },
  big: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 52, borderRadius: 999 },
  bigText: { fontFamily: fonts.heavy, fontSize: 16 },
}));
