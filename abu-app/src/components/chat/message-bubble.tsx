/**
 * One message in a chat (src/app/chat/[id].tsx): yours on the right in ink, others' on the left on a card with the
 * sender's name in their part's colour (in the group and part chats). Text, with the people it mentions picked out
 * (you most of all); a voice message; someone singing their part (the song and part named, opening the song); a
 * photo (tap to see it whole; kept on the phone once seen). A reply shows what it answers; reactions sit under it;
 * "Edited" by the time. A long press (or the "•••") offers reactions, Reply, Edit, Copy and Delete. `PendingBubble`
 * is a message of yours still waiting to be sent (src/chat/outbox.ts).
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { chatMediaUrl, type ChatMessage } from '@/api/client';
import { useMediaHeaders } from '@/chat/media';
import type { PendingMessage } from '@/chat/outbox';
import { fmtTime } from '@/lib/dates';
import { partName } from '@/solfa';
import { makeStyles, useColors, usePartInk } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { clock } from './clock';
import { VoicePlayer } from './voice-player';

/** A message's words, with each "@Name" it mentions picked out (you, most of all). */
function Words({ body, mentions, myId, ink, style }: { body: string; mentions: ChatMessage['mentions']; myId?: string; ink: string; style: object }) {
  const colors = useColors();
  if (!mentions.length) return <Text style={[style, { color: ink }]} selectable>{body}</Text>;
  const names = [...mentions].sort((a, b) => b.name.length - a.name.length);
  const pieces: { text: string; who?: (typeof mentions)[number] }[] = [];
  let rest = body;
  while (rest) {
    let at = -1;
    let who: (typeof mentions)[number] | undefined;
    for (const m of names) {
      const i = rest.indexOf(`@${m.name}`);
      if (i >= 0 && (at < 0 || i < at)) {
        at = i;
        who = m;
      }
    }
    if (at < 0 || !who) {
      pieces.push({ text: rest });
      break;
    }
    if (at > 0) pieces.push({ text: rest.slice(0, at) });
    pieces.push({ text: `@${who.name}`, who });
    rest = rest.slice(at + who.name.length + 1);
  }
  return (
    <Text style={[style, { color: ink }]} selectable>
      {pieces.map((p, i) =>
        p.who ? (
          <Text key={i} style={{ fontFamily: fonts.heavy, color: p.who.id === myId ? colors.primary : ink, textDecorationLine: p.who.id === myId ? 'none' : 'underline' }}>
            {p.text}
          </Text>
        ) : (
          p.text
        ),
      )}
    </Text>
  );
}

export function MessageBubble({
  message,
  mine,
  myId,
  showName,
  partOf,
  onActions,
  onReact,
  onPhoto,
}: {
  message: ChatMessage;
  mine: boolean;
  myId?: string;
  /** Group and part chats: who sent it. */
  showName: boolean;
  /** The sender's part, for the colour of their name. */
  partOf: string | null;
  onActions(): void;
  onReact(emoji: string, mine: boolean): void;
  onPhoto(url: string): void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const partInk = usePartInk();
  const headers = useMediaHeaders();
  const m = message;
  const ink = mine ? colors.onInk : colors.ink;
  const soft = mine ? colors.onInk : colors.muted;
  const media = m.media_key ? chatMediaUrl(m.media_key) : '';
  const photoWidth = 230;
  const photoHeight = m.width && m.height ? Math.min(320, Math.round((photoWidth * m.height) / m.width)) : 200;
  return (
    <View style={[styles.line, mine ? styles.lineMine : null]}>
      <Pressable
        onLongPress={onActions}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityHint="Long press for reactions, reply and more"
        style={[styles.bubble, mine ? [styles.mine, { backgroundColor: colors.ink }] : [styles.theirs, { backgroundColor: colors.card, borderColor: colors.line }]]}
      >
        {showName && !mine && (m.sender_name || !m.sender_id) ? (
          <Text style={[styles.name, { color: m.sender_name ? (partOf ? partInk(partOf) : colors.accent) : colors.muted }]} numberOfLines={1}>
            {m.sender_name ?? 'Deleted account'}
          </Text>
        ) : null}
        {m.reply ? (
          <View style={[styles.quote, { borderLeftColor: mine ? colors.onInk : colors.accent, backgroundColor: mine ? 'rgba(255,255,255,0.12)' : colors.board }]}>
            <Text style={[styles.quoteName, { color: soft }]} numberOfLines={1}>
              {m.reply.sender_name ?? 'Someone'}
            </Text>
            <Text style={[styles.quoteText, { color: soft }]} numberOfLines={2}>
              {m.reply.deleted ? 'A deleted message' : m.reply.kind === 'voice' ? '🎤 Voice message' : m.reply.kind === 'singing' ? '🎶 Singing' : m.reply.kind === 'photo' ? `📷 ${m.reply.body || 'Photo'}` : m.reply.body}
            </Text>
          </View>
        ) : null}
        {m.deleted ? (
          <Text style={[styles.deleted, { color: soft }]}>This message was deleted</Text>
        ) : (
          <>
            {m.kind === 'singing' ? (
              <Pressable onPress={() => m.song_id && router.push({ pathname: '/song/[id]', params: { id: m.song_id } })} accessibilityRole="link" style={styles.sang}>
                <Text style={[styles.sangText, { color: ink }]} numberOfLines={2}>
                  🎶 {m.part ? `${partName(m.part)} · ` : ''}
                  {m.song_title ?? 'a song'}
                </Text>
                {m.song_id ? <Text style={[styles.open, { color: mine ? colors.onInk : colors.link }]}>Open the song ›</Text> : null}
              </Pressable>
            ) : null}
            {(m.kind === 'voice' || m.kind === 'singing') && media ? (
              <VoicePlayer mediaKey={m.media_key} durationMs={m.duration_ms ?? 0} ink={ink} track={mine ? 'rgba(255,255,255,0.25)' : colors.line} label={m.kind === 'singing' ? 'the singing' : 'the voice message'} />
            ) : null}
            {m.kind === 'photo' && media ? (
              <Pressable onPress={() => onPhoto(media)} accessibilityRole="imagebutton" accessibilityLabel="Photo: tap to see it whole">
                <Image source={{ uri: media, headers }} cachePolicy="disk" style={[styles.photo, { width: photoWidth, height: photoHeight, backgroundColor: colors.board }]} contentFit="cover" />
              </Pressable>
            ) : null}
            {m.body ? <Words body={m.body} mentions={m.mentions} myId={myId} ink={ink} style={styles.text} /> : null}
          </>
        )}
        <View style={styles.foot}>
          <Text style={[styles.time, { color: soft }]}>
            {m.edited_at && !m.deleted ? 'Edited · ' : ''}
            {fmtTime(m.created_at)}
          </Text>
          <Pressable onPress={onActions} accessibilityRole="button" accessibilityLabel="Reactions, reply and more" hitSlop={10}>
            <Text style={[styles.more, { color: soft }]}>•••</Text>
          </Pressable>
        </View>
      </Pressable>
      {m.reactions.length ? (
        <View style={[styles.reactions, mine ? { alignSelf: 'flex-end' } : null]}>
          {m.reactions.map((r) => (
            <Pressable
              key={r.emoji}
              onPress={() => onReact(r.emoji, r.mine)}
              accessibilityRole="button"
              accessibilityLabel={`${r.emoji} ${r.count}: ${r.names.join(', ')}${r.mine ? '. Tap to take yours away' : '. Tap to add yours'}`}
              style={[styles.reaction, { backgroundColor: r.mine ? colors.accentTint : colors.card, borderColor: r.mine ? colors.accentLine : colors.line }]}
            >
              <Text style={styles.reactionText}>
                {r.emoji}
                {r.count > 1 ? <Text style={[styles.reactionCount, { color: colors.ink }]}> {r.count}</Text> : null}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** A message of yours still waiting to be sent: what it is, "Waiting to send", or why it wasn't, with Try again. */
export function PendingBubble({ pending, onRetry, onDrop }: { pending: PendingMessage; onRetry(): void; onDrop(): void }) {
  const styles = useStyles();
  const colors = useColors();
  const p = pending.input;
  const what =
    p.kind === 'voice'
      ? `🎤 Voice message · ${clock(p.duration_ms ?? 0)}`
      : p.kind === 'singing'
        ? `🎶 ${pending.song_title ?? 'Singing your part'} · ${clock(p.duration_ms ?? 0)}`
        : p.kind === 'photo'
          ? '📷 Photo'
          : null;
  return (
    <View style={[styles.line, styles.lineMine]}>
      <View style={[styles.bubble, styles.mine, { backgroundColor: colors.ink, opacity: pending.error ? 1 : 0.75 }]}>
        {pending.reply ? (
          <View style={[styles.quote, { borderLeftColor: colors.onInk, backgroundColor: 'rgba(255,255,255,0.12)' }]}>
            <Text style={[styles.quoteName, { color: colors.onInk }]} numberOfLines={1}>
              {pending.reply.sender_name ?? 'Someone'}
            </Text>
            <Text style={[styles.quoteText, { color: colors.onInk }]} numberOfLines={1}>
              {pending.reply.body || '…'}
            </Text>
          </View>
        ) : null}
        {what ? <Text style={[styles.sangText, { color: colors.onInk }]}>{what}</Text> : null}
        {p.body ? <Text style={[styles.text, { color: colors.onInk }]}>{p.body}</Text> : null}
        <View style={styles.foot}>
          <Text style={[styles.time, { color: colors.onInk }]} accessibilityLiveRegion="polite">
            {pending.error ? `Not sent: ${pending.error}` : '🕓 Waiting to send'}
          </Text>
        </View>
        {pending.error ? (
          <View style={styles.pendingActions}>
            <Pressable onPress={onRetry} accessibilityRole="button" style={[styles.pendingButton, { borderColor: colors.onInk }]}>
              <Text style={[styles.pendingButtonText, { color: colors.onInk }]}>Try again</Text>
            </Pressable>
            <Pressable onPress={onDrop} accessibilityRole="button" style={[styles.pendingButton, { borderColor: colors.onInk }]}>
              <Text style={[styles.pendingButtonText, { color: colors.onInk }]}>Delete</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={onDrop} accessibilityRole="button" accessibilityLabel="Don’t send it" hitSlop={8} style={{ alignSelf: 'flex-end' }}>
            <Text style={[styles.time, { color: colors.onInk, textDecorationLine: 'underline' }]}>Don’t send</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  pendingActions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
  pendingButton: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  pendingButtonText: { fontFamily: fonts.bold, fontSize: 12.5 },
  line: { alignItems: 'flex-start', marginVertical: 3, paddingHorizontal: 12 },
  lineMine: { alignItems: 'flex-end' },
  bubble: { maxWidth: '84%', borderRadius: 16, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 5, gap: 5 },
  mine: { borderBottomRightRadius: 5 },
  theirs: { borderWidth: 1, borderBottomLeftRadius: 5 },
  name: { fontFamily: fonts.heavy, fontSize: 12.5 },
  quote: { borderLeftWidth: 3, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 5 },
  quoteName: { fontFamily: fonts.heavy, fontSize: 12 },
  quoteText: { fontFamily: fonts.body, fontSize: 12.5 },
  deleted: { fontFamily: fonts.body, fontStyle: 'italic', fontSize: 14 },
  text: { fontFamily: fonts.body, fontSize: 15.5, lineHeight: 21 },
  sang: { gap: 2 },
  sangText: { fontFamily: fonts.heavy, fontSize: 14 },
  open: { fontFamily: fonts.bold, fontSize: 12.5 },
  photo: { borderRadius: 10 },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 10 },
  time: { fontFamily: fonts.body, fontSize: 11 },
  more: { fontFamily: fonts.heavy, fontSize: 11, letterSpacing: 1 },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: -2, paddingHorizontal: 6 },
  reaction: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  reactionText: { fontSize: 14 },
  reactionCount: { fontFamily: fonts.bold, fontSize: 12 },
}));
