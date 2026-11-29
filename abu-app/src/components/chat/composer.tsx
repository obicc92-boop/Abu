/**
 * Writing in a chat: text, a voice message (the microphone: tap to record, then send or throw away), a photo or
 * singing your part (the "+"), and replying to a message (shown above, with ✕). In the group chat kept to leaders,
 * members see why they can't write there.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { api, type ChatMessage, type NewChatMessage } from '@/api/client';
import { BottomSheet } from '@/components/bottom-sheet';
import { CloseIcon, PictureIcon, PlusIcon } from '@/components/icons';
import { pickChatPhoto } from '@/chat/photo';
import { canRecord, MAX_RECORDING_MS, startRecording, type Recorder } from '@/chat/recorder';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { clock } from './voice-player';

export function Composer({
  chatId,
  canPost,
  replyTo,
  onCancelReply,
  onSent,
  onSing,
}: {
  chatId: string;
  canPost: boolean;
  replyTo: ChatMessage | null;
  onCancelReply(): void;
  onSent(message: ChatMessage): void;
  onSing(): void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [recorder, setRecorder] = useState<Recorder | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);

  // The recording's time and level, while recording.
  useEffect(() => {
    if (!recorder) return;
    const t = setInterval(() => {
      setElapsed(Date.now() - recorder.startedAt);
      setLevel(recorder.level());
    }, 120);
    return () => clearInterval(t);
  }, [recorder]);

  if (!canPost) {
    return (
      <View style={[styles.closed, { borderColor: colors.line }]}>
        <Text style={styles.closedText}>Only leaders can post in the group chat now. Write in your part’s chat, or to a leader.</Text>
      </View>
    );
  }

  const send = async (message: NewChatMessage, label: string) => {
    setBusy(label);
    setError(null);
    try {
      const sent = await api.sendMessage(chatId, { ...message, ...(replyTo ? { reply_to: replyTo.id } : {}) });
      onSent(sent);
      onCancelReply();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'It didn’t send. Try again.');
      return false;
    } finally {
      setBusy(null);
    }
  };
  const sendText = async () => {
    const body = text.trim();
    if (!body || busy) return;
    if (await send({ body }, 'Sending…')) setText('');
  };
  const record = async () => {
    setError(null);
    try {
      const r = await startRecording(() => void finishRecording(r));
      setElapsed(0);
      setRecorder(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recording didn’t start.');
    }
  };
  async function finishRecording(r: Recorder | null = recorder) {
    if (!r) return;
    setRecorder(null);
    try {
      const rec = await r.stop();
      if (rec.durationMs < 600) return setError('That was too short. Tap the microphone, speak, then tap Send.');
      setBusy('Sending the recording…');
      const up = await api.uploadChatMedia(chatId, rec.blob, rec.type);
      await send({ kind: 'voice', media_key: up.key, media_type: rec.type, duration_ms: rec.durationMs }, 'Sending the recording…');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The recording didn’t send. Try again.');
    } finally {
      setBusy(null);
    }
  }
  const photo = async () => {
    setAdding(false);
    setError(null);
    try {
      const picked = await pickChatPhoto();
      if (!picked) return;
      setBusy('Sending the photo…');
      const up = await api.uploadChatMedia(chatId, picked.image, picked.type);
      if (await send({ kind: 'photo', media_key: up.key, media_type: picked.type, width: picked.width, height: picked.height, body: text.trim() }, 'Sending the photo…')) setText('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The photo didn’t send. Try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={[styles.wrap, { borderColor: colors.line }]}>
      {replyTo ? (
        <View style={[styles.reply, { borderLeftColor: colors.accent, backgroundColor: colors.board }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.replyName} numberOfLines={1}>
              Replying to {replyTo.sender_name ?? 'someone'}
            </Text>
            <Text style={styles.replyText} numberOfLines={1}>
              {replyTo.kind === 'voice' ? '🎤 Voice message' : replyTo.kind === 'singing' ? `🎶 ${replyTo.song_title ?? 'Singing'}` : replyTo.kind === 'photo' ? `📷 ${replyTo.body || 'Photo'}` : replyTo.body}
            </Text>
          </View>
          <Pressable onPress={onCancelReply} accessibilityRole="button" accessibilityLabel="Don’t reply" hitSlop={10}>
            <CloseIcon color={colors.muted} size={14} />
          </Pressable>
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {busy ? <Text style={styles.busy}>{busy}</Text> : null}
      {recorder ? (
        <View style={styles.row}>
          <Pressable onPress={() => (recorder.cancel(), setRecorder(null))} accessibilityRole="button" accessibilityLabel="Throw the recording away" style={[styles.round, { backgroundColor: colors.board }]}>
            <Svg width={18} height={18} viewBox="0 0 24 24">
              <Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" stroke={colors.danger} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Pressable>
          <View style={[styles.recording, { backgroundColor: colors.board }]} accessibilityLiveRegion="polite">
            <View style={[styles.dot, { backgroundColor: colors.danger, opacity: 0.5 + level / 2 }]} />
            <Text style={styles.clock}>
              {clock(elapsed)} <Text style={styles.limit}>/ {clock(MAX_RECORDING_MS)}</Text>
            </Text>
            <View style={styles.levelTrack}>
              <View style={[styles.levelFill, { width: `${Math.round(level * 100)}%`, backgroundColor: colors.primary }]} />
            </View>
          </View>
          <Pressable onPress={() => void finishRecording()} accessibilityRole="button" accessibilityLabel="Send the recording" style={[styles.round, { backgroundColor: colors.primary }]}>
            <SendIcon color={colors.onPrimary} />
          </Pressable>
        </View>
      ) : (
        <View style={styles.row}>
          <Pressable onPress={() => setAdding(true)} disabled={!!busy} accessibilityRole="button" accessibilityLabel="Send a photo, or sing your part" style={[styles.round, { backgroundColor: colors.board }]}>
            <PlusIcon color={colors.ink} size={20} />
          </Pressable>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Message"
            placeholderTextColor={colors.placeholder}
            multiline
            maxLength={4000}
            accessibilityLabel="Message"
            onKeyPress={(e) => {
              // On a computer, Enter sends and Shift+Enter starts a new line.
              const k = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
              if (k.key === 'Enter' && !k.shiftKey && typeof document !== 'undefined' && !/Android|iPhone|iPad/.test(navigator.userAgent)) {
                (e as unknown as { preventDefault(): void }).preventDefault();
                void sendText();
              }
            }}
            style={[styles.input, { color: colors.ink, backgroundColor: colors.card, borderColor: colors.line }]}
          />
          {text.trim() ? (
            <Pressable onPress={() => void sendText()} disabled={!!busy} accessibilityRole="button" accessibilityLabel="Send" style={[styles.round, { backgroundColor: colors.primary }]}>
              <SendIcon color={colors.onPrimary} />
            </Pressable>
          ) : (
            <Pressable
              onPress={() => void record()}
              disabled={!!busy || !canRecord()}
              accessibilityRole="button"
              accessibilityLabel="Record a voice message"
              style={[styles.round, { backgroundColor: colors.primary, opacity: canRecord() ? 1 : 0.4 }]}
            >
              <MicIcon color={colors.onPrimary} />
            </Pressable>
          )}
        </View>
      )}
      <BottomSheet open={adding} onClose={() => setAdding(false)} title="Send">
        <SheetChoice icon={<PictureIcon color={colors.ink} />} title="A photo" sub="From your gallery or camera" onPress={() => void photo()} />
        <SheetChoice
          icon={<Text style={{ fontSize: 20 }}>🎶</Text>}
          title="Sing your part"
          sub="Record yourself singing a song’s part, for your leader to hear"
          onPress={() => {
            setAdding(false);
            onSing();
          }}
        />
      </BottomSheet>
    </View>
  );
}

function SheetChoice({ icon, title, sub, onPress }: { icon: ReactNode; title: string; sub: string; onPress(): void }) {
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={sub} style={styles.choice}>
      <View style={styles.choiceIcon}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.choiceTitle}>{title}</Text>
        <Text style={styles.choiceSub}>{sub}</Text>
      </View>
    </Pressable>
  );
}

export function MicIcon({ color, size = 20 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Rect x={9} y={3} width={6} height={11} rx={3} fill={color} />
      <Path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" stroke={color} strokeWidth={2} fill="none" strokeLinecap="round" />
    </Svg>
  );
}

function SendIcon({ color }: { color: string }) {
  return (
    <Svg width={19} height={19} viewBox="0 0 24 24">
      <Path d="M3.5 11.5 20 4l-5.5 16.5-3-7z" fill={color} />
    </Svg>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { borderTopWidth: 1, backgroundColor: colors.sand, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 8, gap: 6 },
  closed: { borderTopWidth: 1, padding: 14, backgroundColor: colors.sand },
  closedText: { fontFamily: fonts.body, fontSize: 13.5, color: colors.muted, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  round: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, minHeight: 42, maxHeight: 140, borderWidth: 1, borderRadius: 21, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontFamily: fonts.body, fontSize: 15.5 },
  reply: { flexDirection: 'row', alignItems: 'center', gap: 10, borderLeftWidth: 3, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  replyName: { fontFamily: fonts.heavy, fontSize: 12.5, color: colors.accent },
  replyText: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  error: { fontFamily: fonts.bold, fontSize: 13, color: colors.danger },
  busy: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  recording: { flex: 1, minHeight: 42, borderRadius: 21, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  clock: { fontFamily: fonts.heavy, fontSize: 15, color: colors.ink },
  limit: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  levelTrack: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.line, overflow: 'hidden' },
  levelFill: { height: 4 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  choiceIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.board, alignItems: 'center', justifyContent: 'center' },
  choiceTitle: { fontFamily: fonts.heavy, fontSize: 15.5, color: colors.ink },
  choiceSub: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
}));
