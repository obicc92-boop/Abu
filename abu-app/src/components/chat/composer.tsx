/**
 * Writing in a chat: text, a voice message (the microphone: tap to record, then send or throw away), a photo or
 * singing your part (the "+"), replying to a message (shown above, with ✕), mentioning someone in the chat ("@" shows
 * who: owner's request, 29 November 2026), and editing your own message's words. Everything goes through the outbox
 * (src/chat/outbox.ts): it shows in the chat at once and is sent as soon as there's a connection. In the group chat
 * kept to leaders, members see why they can't write there.
 */
import { useState, type ReactNode } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { api, type ChatMessage } from '@/api/client';
import { BottomSheet } from '@/components/bottom-sheet';
import { CloseIcon, PictureIcon, PlusIcon } from '@/components/icons';
import { queueMessage } from '@/chat/outbox';
import { pickChatPhoto } from '@/chat/photo';
import { MAX_RECORDING_MS } from '@/chat/recording';
import { useRecorder } from '@/chat/use-recorder';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { clock } from './clock';

export type Person = { id: string; name: string };

/** Who the text mentions: each person whose "@Name" is in it. */
export const mentionsIn = (text: string, people: Person[]) => people.filter((p) => text.includes(`@${p.name}`)).map((p) => p.id);

/** What a reply shows of the message it answers. */
export const replyOf = (m: ChatMessage): ChatMessage['reply'] => ({ id: m.id, sender_name: m.sender_name, kind: m.kind, body: m.body, deleted: m.deleted });

/** "@" and what's typed after it, at the end of the text: who to suggest. */
function mentionQuery(text: string): string | null {
  const m = text.match(/(?:^|\s)@([^@\n]{0,30})$/);
  return m ? m[1] : null;
}

export function Composer({
  chatId,
  canPost,
  people,
  replyTo,
  onCancelReply,
  editing,
  onCancelEdit,
  onEdited,
  onSing,
}: {
  chatId: string;
  canPost: boolean;
  /** Who can be mentioned: the chat's people, not you. */
  people: Person[];
  replyTo: ChatMessage | null;
  onCancelReply(): void;
  /** Your message being edited, its words in the box. */
  editing: ChatMessage | null;
  onCancelEdit(): void;
  onEdited(message: ChatMessage): void;
  onSing(): void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const [text, setText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const recorder = useRecorder();

  // A message chosen to edit: its words in the box (once, so what's typed isn't put back).
  if (editing && editing.id !== editingId) {
    setEditingId(editing.id);
    setText(editing.body);
  } else if (!editing && editingId) {
    setEditingId(null);
    setText('');
  }

  if (!canPost) {
    return (
      <View style={[styles.closed, { borderColor: colors.line }]}>
        <Text style={styles.closedText}>Only leaders can post in the group chat now. Write in your part’s chat, or to a leader.</Text>
      </View>
    );
  }

  const query = mentionQuery(text);
  const suggestions = query === null ? [] : people.filter((p) => p.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(query.toLowerCase())) || p.name.toLowerCase().startsWith(query.toLowerCase())).slice(0, 5);
  const mention = (p: Person) => setText(text.replace(/@([^@\n]{0,30})$/, `@${p.name} `));
  const reply = replyTo ? { reply_to: replyTo.id } : {};
  const done = () => {
    onCancelReply();
    setError(null);
  };

  const sendText = async () => {
    const body = text.trim();
    if (!body || busy) return;
    if (editing) {
      setBusy('Saving…');
      try {
        onEdited(await api.editMessage(editing.id, body, mentionsIn(body, people)));
        setText('');
        onCancelEdit();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'It wasn’t saved. Try again.');
      } finally {
        setBusy(null);
      }
      return;
    }
    setText('');
    await queueMessage(chatId, { body, mentions: mentionsIn(body, people), ...reply }, undefined, replyTo ? replyOf(replyTo) : undefined);
    done();
  };
  const record = async () => {
    setError(null);
    try {
      await recorder.start(() => void finishRecording());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recording didn’t start.');
    }
  };
  async function finishRecording() {
    try {
      const rec = await recorder.stop();
      if (rec.durationMs < 600) return setError('That was too short. Tap the microphone, speak, then tap Send.');
      await queueMessage(chatId, { kind: 'voice', media_type: rec.type, duration_ms: rec.durationMs, ...reply }, { blob: rec.blob, uri: rec.uri }, replyTo ? replyOf(replyTo) : undefined);
      done();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The recording didn’t send. Try again.');
    }
  }
  const photo = async () => {
    setAdding(false);
    setError(null);
    try {
      const picked = await pickChatPhoto();
      if (!picked) return;
      const caption = text.trim();
      setText('');
      await queueMessage(
        chatId,
        { kind: 'photo', media_type: picked.type, width: picked.width, height: picked.height, body: caption, mentions: mentionsIn(caption, people), ...reply },
        { blob: picked.image, uri: picked.uri },
        replyTo ? replyOf(replyTo) : undefined,
      );
      done();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The photo didn’t send. Try again.');
    }
  };

  return (
    <View style={[styles.wrap, { borderColor: colors.line }]}>
      {editing ? (
        <Banner title="Editing your message" text={editing.body} onClose={onCancelEdit} closeLabel="Don’t edit" />
      ) : replyTo ? (
        <Banner
          title={`Replying to ${replyTo.sender_name ?? 'someone'}`}
          text={replyTo.kind === 'voice' ? '🎤 Voice message' : replyTo.kind === 'singing' ? `🎶 ${replyTo.song_title ?? 'Singing'}` : replyTo.kind === 'photo' ? `📷 ${replyTo.body || 'Photo'}` : replyTo.body}
          onClose={onCancelReply}
          closeLabel="Don’t reply"
        />
      ) : null}
      {suggestions.length ? (
        <View style={[styles.suggestions, { backgroundColor: colors.card, borderColor: colors.line }]}>
          {suggestions.map((p) => (
            <Pressable key={p.id} onPress={() => mention(p)} accessibilityRole="button" accessibilityLabel={`Mention ${p.name}`} style={styles.suggestion}>
              <Text style={styles.suggestionText}>@{p.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {busy ? <Text style={styles.busy}>{busy}</Text> : null}
      {recorder.recording ? (
        <View style={styles.row}>
          <Pressable onPress={recorder.cancel} accessibilityRole="button" accessibilityLabel="Throw the recording away" style={[styles.round, { backgroundColor: colors.board }]}>
            <Svg width={18} height={18} viewBox="0 0 24 24">
              <Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" stroke={colors.danger} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </Pressable>
          <View style={[styles.recording, { backgroundColor: colors.board }]} accessibilityLiveRegion="polite">
            <View style={[styles.dot, { backgroundColor: colors.danger, opacity: 0.5 + recorder.level / 2 }]} />
            <Text style={styles.clock}>
              {clock(recorder.elapsed)} <Text style={styles.limit}>/ {clock(MAX_RECORDING_MS)}</Text>
            </Text>
            <View style={styles.levelTrack}>
              <View style={[styles.levelFill, { width: `${Math.round(recorder.level * 100)}%`, backgroundColor: colors.primary }]} />
            </View>
          </View>
          <Pressable onPress={() => void finishRecording()} accessibilityRole="button" accessibilityLabel="Send the recording" style={[styles.round, { backgroundColor: colors.primary }]}>
            <SendIcon color={colors.onPrimary} />
          </Pressable>
        </View>
      ) : (
        <View style={styles.row}>
          {!editing ? (
            <Pressable onPress={() => setAdding(true)} disabled={!!busy} accessibilityRole="button" accessibilityLabel="Send a photo, or sing your part" style={[styles.round, { backgroundColor: colors.board }]}>
              <PlusIcon color={colors.ink} size={20} />
            </Pressable>
          ) : null}
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={editing ? 'Your message' : 'Message'}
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
          {text.trim() || editing ? (
            <Pressable onPress={() => void sendText()} disabled={!!busy} accessibilityRole="button" accessibilityLabel={editing ? 'Save the change' : 'Send'} style={[styles.round, { backgroundColor: colors.primary }]}>
              <SendIcon color={colors.onPrimary} />
            </Pressable>
          ) : (
            <Pressable
              onPress={() => void record()}
              disabled={!!busy || !recorder.supported}
              accessibilityRole="button"
              accessibilityLabel="Record a voice message"
              style={[styles.round, { backgroundColor: colors.primary, opacity: recorder.supported ? 1 : 0.4 }]}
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

function Banner({ title, text, onClose, closeLabel }: { title: string; text: string; onClose(): void; closeLabel: string }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={[styles.reply, { borderLeftColor: colors.accent, backgroundColor: colors.board }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.replyName} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.replyText} numberOfLines={1}>
          {text}
        </Text>
      </View>
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={closeLabel} hitSlop={10}>
        <CloseIcon color={colors.muted} size={14} />
      </Pressable>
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
  suggestions: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  suggestion: { paddingHorizontal: 14, paddingVertical: 10 },
  suggestionText: { fontFamily: fonts.bold, fontSize: 15, color: colors.link },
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
