/**
 * A chat (owner's request, 29 November 2026; see abu-api/src/domain/chats.ts): its messages, newest at the bottom,
 * coming in live (src/chat/live.ts) and older ones as you scroll up, under day headings; yours still waiting to be
 * sent at the bottom (src/chat/outbox.ts); writing (Composer: "@" to mention); a long press on a message for
 * reactions, Reply, Edit (your own), Copy and Delete; a photo seen whole; the chat's people, and for a leader in the
 * group chat, "Only leaders can post". Opening it marks it read. Its newest messages are kept on the phone (the
 * query cache), with their recordings and photos (src/chat/media.ts), so it opens without data.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { FlatList, Modal, Platform, Pressable, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api, avatarUrl, type ChatMessage } from '@/api/client';
import { BottomSheet } from '@/components/bottom-sheet';
import { MessageBubble, PendingBubble } from '@/components/chat/message-bubble';
import { Composer } from '@/components/chat/composer';
import { SingSheet } from '@/components/chat/sing-sheet';
import { BackIcon, CloseIcon } from '@/components/icons';
import { Avatar, Button, ErrorText, Loading } from '@/components/ui';
import { groupOfChat } from '@/chat/ids';
import { appInView, liveConnected, useLiveConnection, useLiveEvents } from '@/chat/live';
import { keepMedia, useMediaHeaders } from '@/chat/media';
import { dropMessage, flush, retryMessage, startOutbox, usePending, useSent, type PendingMessage } from '@/chat/outbox';
import { dayKey, fmtDate } from '@/lib/dates';
import { partName, partPlural } from '@/solfa';
import { useSession } from '@/state/session';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

const REACTIONS = ['👍', '❤️', '😂', '🙏', '👏', '🎶'];

/** The messages of a chat, newest first, kept up to date. */
function useConversation(chatId: string) {
  const queryClient = useQueryClient();
  // What was kept on the phone shows as soon as it's restored (offline too); the server's latest follows.
  const kept = useQuery({ queryKey: ['chat-messages', chatId], queryFn: () => api.messages(chatId), enabled: false }).data;
  const [messages, setMessages] = useState<ChatMessage[]>(kept ?? []);
  const [loaded, setLoaded] = useState(!!kept);
  const [shownKept, setShownKept] = useState(!!kept);
  if (kept && !shownKept) {
    setShownKept(true);
    if (!messages.length) {
      setMessages(kept);
      setLoaded(true);
    }
  }
  const [error, setError] = useState<string | null>(null);
  const [allOlder, setAllOlder] = useState(false);
  const older = useRef(false);
  // The newest message fetched from the chat's list: newer ones are asked for after it. Not the newest shown, which
  // may be your own just sent, after others' still to fetch.
  const fetchedTo = useRef<string | null>(kept?.[0]?.created_at ?? null);
  const fetched = useCallback((got: ChatMessage[]) => {
    const top = got[0]?.created_at;
    if (top && (!fetchedTo.current || top > fetchedTo.current)) fetchedTo.current = top;
  }, []);
  const latest = useRef<ChatMessage[]>([]);
  useEffect(() => {
    latest.current = messages;
  });
  // The newest 50 kept on the phone, for opening without data.
  useEffect(() => {
    if (messages.length) queryClient.setQueryData(['chat-messages', chatId], messages.slice(0, 50));
  }, [messages, chatId, queryClient]);

  const merge = useCallback((incoming: ChatMessage[]) => {
    setMessages((now) => {
      const byId = new Map(now.map((m) => [m.id, m]));
      for (const m of incoming) byId.set(m.id, m);
      return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
    });
  }, []);
  const read = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Not marked read while the app is out of sight (the messages are notified instead); done once it's back.
  const owed = useRef(false);
  const markRead = useCallback(() => {
    if (read.current) clearTimeout(read.current);
    read.current = setTimeout(() => {
      if (!appInView()) {
        owed.current = true;
        return;
      }
      owed.current = false;
      void api
        .markRead(chatId)
        .then(() => Promise.all([queryClient.invalidateQueries({ queryKey: ['chats'] }), queryClient.invalidateQueries({ queryKey: ['chats-unread'] })]))
        .catch(() => {});
    }, 600);
  }, [chatId, queryClient]);
  const newer = useCallback(async () => {
    try {
      // Fifty at a time from the last fetched, until there are no more (a phone away for a while).
      for (let rounds = 0; rounds < 20; rounds++) {
        const after = fetchedTo.current ?? latest.current[0]?.created_at;
        const got = await api.messages(chatId, after ? { after } : {});
        fetched(got);
        if (got.length) {
          merge(got);
          markRead();
        }
        if (got.length < 50 || !after) break;
      }
      setLoaded(true);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The messages didn’t load.');
    }
  }, [chatId, merge, markRead, fetched]);
  const loadOlder = useCallback(async () => {
    const last = latest.current.at(-1);
    if (!last || older.current || allOlder) return;
    older.current = true;
    try {
      const got = await api.messages(chatId, { before: last.created_at });
      if (got.length < 50) setAllOlder(true);
      merge(got);
    } catch {
      // Offline: the older ones come when there's a connection (scrolling up again).
    } finally {
      older.current = false;
    }
  }, [chatId, merge, allOlder]);
  const refresh = useCallback(
    async (messageId: string) => {
      try {
        merge([await api.message(messageId)]);
      } catch {
        // Gone, or not ours.
      }
    },
    [merge],
  );

  useEffect(() => {
    let live = true;
    void api
      .messages(chatId)
      .then((got) => {
        if (!live) return;
        fetched(got);
        setMessages(got);
        setAllOlder(got.length < 50);
        setLoaded(true);
        markRead();
        // Its newest recordings and photos, kept to hear and see without data.
        void keepMedia(got);
      })
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : 'The chat didn’t load.'));
    return () => {
      live = false;
    };
  }, [chatId, markRead, fetched]);
  useLiveEvents((e) => {
    if (e.type === 'reconnected') {
      void flush();
      if (owed.current) markRead();
      return void newer();
    }
    if (e.chat_id !== chatId) return;
    if (e.type === 'message') void newer();
    else if (e.type === 'reaction' || e.type === 'deleted' || e.type === 'edited') void refresh(e.message_id);
    else if (e.type === 'chat') void queryClient.invalidateQueries({ queryKey: ['chat', chatId] });
  });
  // Without the live connection (a bad network), a look every 12 seconds.
  useEffect(() => {
    const t = setInterval(() => !liveConnected() && appInView() && void newer(), 12_000);
    return () => clearInterval(t);
  }, [newer]);
  return { messages, loaded, error, allOlder, loadOlder, merge, refresh, newer };
}

type Item = { kind: 'message'; message: ChatMessage } | { kind: 'pending'; pending: PendingMessage } | { kind: 'day'; key: string; label: string };

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = dayKey();
  const yesterday = dayKey(new Date(Date.now() - 864e5));
  const k = dayKey(d);
  return k === today ? 'Today' : k === yesterday ? 'Yesterday' : `${fmtDate(d)}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}`;
}

export default function ChatScreen() {
  const { id: raw } = useLocalSearchParams<{ id: string }>();
  const chatId = decodeURIComponent(raw ?? '');
  const styles = useStyles();
  const colors = useColors();
  const s = useSession();
  const queryClient = useQueryClient();
  useLiveConnection(groupOfChat(chatId) || null);
  const details = useQuery({ queryKey: ['chat', chatId], queryFn: () => api.chat(chatId), enabled: !!chatId && s.status === 'signedIn' });
  const convo = useConversation(chatId);
  const me = s.profile?.id;
  const headers = useMediaHeaders();
  // Yours still waiting to be sent; as each is taken, the message itself.
  const pending = usePending(chatId);
  const sent = useCallback((m: ChatMessage) => m.chat_id === chatId && convo.merge([m]), [chatId, convo]);
  useSent(sent);
  // Sent as soon as there's a connection, even in a chat opened straight from a notification.
  useEffect(() => startOutbox(), []);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [acting, setActing] = useState<ChatMessage | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [info, setInfo] = useState(false);
  const [singing, setSinging] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const d = details.data;
  const partOf = useMemo(() => new Map((d?.people ?? []).map((p) => [p.id, p.part])), [d]);
  const items = useMemo(() => {
    // One that has arrived (live, before the outbox let it go) shows once, as sent.
    const arrived = new Set(convo.messages.map((m) => m.client_id).filter(Boolean));
    const out: Item[] = pending
      .filter((p) => !arrived.has(p.client_id))
      .reverse()
      .map((p): Item => ({ kind: 'pending', pending: p }));
    const list = convo.messages;
    list.forEach((m, i) => {
      out.push({ kind: 'message', message: m });
      const next = list[i + 1];
      if ((next && dayKey(new Date(next.created_at)) !== dayKey(new Date(m.created_at))) || (!next && convo.allOlder)) {
        out.push({ kind: 'day', key: `day-${m.id}`, label: dayLabel(m.created_at) });
      }
    });
    return out;
  }, [convo.messages, convo.allOlder, pending]);
  const people = useMemo(() => (d?.people ?? []).filter((p) => p.id !== me).map((p) => ({ id: p.id, name: p.name })), [d, me]);

  const title = d ? (d.kind === 'part' ? partPlural(d.part ?? d.name) : d.name) : 'Chat';
  const sub = d
    ? d.kind === 'direct'
      ? [d.people.find((p) => p.id !== me)?.part ? partName(d.people.find((p) => p.id !== me)!.part!) : null, d.group_name].filter(Boolean).join(' · ')
      : `${d.kind === 'part' ? `${d.group_name} · ` : ''}${d.people.length} ${d.people.length === 1 ? 'person' : 'people'}${d.leaders_only ? ' · only leaders post' : ''}`
    : '';
  const react = async (m: ChatMessage, emoji: string, mineAlready: boolean) => {
    setActing(null);
    try {
      convo.merge([await api.react(m.id, mineAlready ? null : emoji)]);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'That didn’t work.');
    }
  };
  const remove = async (m: ChatMessage) => {
    try {
      await api.deleteMessage(m.id);
      await convo.refresh(m.id);
      setActing(null);
      setDeleting(false);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'It wasn’t deleted.');
    }
  };
  const copy = (m: ChatMessage) => {
    if (Platform.OS === 'web' && m.body) void navigator.clipboard?.writeText(m.body).catch(() => {});
    setActing(null);
  };
  const canDelete = (m: ChatMessage) => !m.deleted && (m.sender_id === me || !!d?.can_moderate);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/chats'));

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
      <View style={[styles.header, { borderColor: colors.line }]}>
        <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} style={styles.back}>
          <BackIcon color={colors.ink} />
        </Pressable>
        <Pressable onPress={() => setInfo(true)} accessibilityRole="button" accessibilityLabel={`${title}: who's in it`} style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          {sub ? (
            <Text style={styles.sub} numberOfLines={1}>
              {sub}
            </Text>
          ) : null}
        </Pressable>
      </View>
      {details.error ? (
        <View style={{ padding: 16 }}>
          <ErrorText message={details.error.message} />
        </View>
      ) : null}
      {!convo.loaded && !convo.error ? <Loading /> : null}
      {convo.error && !convo.loaded ? (
        <View style={{ padding: 16 }}>
          <ErrorText message={convo.error} />
        </View>
      ) : null}
      {convo.loaded ? (
        <FlatList
          inverted
          data={items}
          keyExtractor={(it) => (it.kind === 'message' ? it.message.id : it.kind === 'pending' ? `pending-${it.pending.client_id}` : it.key)}
          onEndReached={() => void convo.loadOlder()}
          onEndReachedThreshold={0.4}
          contentContainerStyle={{ paddingVertical: 10 }}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyText}>
                {d?.kind === 'direct' ? `Say hello to ${d.name}.` : d?.kind === 'part' ? `The ${partPlural(d.part ?? '')}’ own chat, with the leaders.` : 'The whole choir’s chat. Say hello!'}
              </Text>
            </View>
          }
          renderItem={({ item }) =>
            item.kind === 'day' ? (
              <View style={styles.day}>
                <Text style={[styles.dayText, { backgroundColor: colors.board }]}>{item.label}</Text>
              </View>
            ) : item.kind === 'pending' ? (
              <PendingBubble pending={item.pending} onRetry={() => void retryMessage(item.pending.client_id)} onDrop={() => void dropMessage(item.pending.client_id)} />
            ) : (
              <MessageBubble
                message={item.message}
                mine={item.message.sender_id === me}
                myId={me}
                showName={d?.kind !== 'direct'}
                partOf={item.message.sender_id ? (partOf.get(item.message.sender_id) ?? null) : null}
                onActions={() => {
                  setActionError(null);
                  setDeleting(false);
                  setActing(item.message);
                }}
                onReact={(emoji, mine) => void react(item.message, emoji, mine)}
                onPhoto={setPhoto}
              />
            )
          }
        />
      ) : (
        <View style={{ flex: 1 }} />
      )}
      {d ? (
        <Composer
          chatId={chatId}
          canPost={d.can_post}
          people={people}
          replyTo={replyTo}
          onCancelReply={() => setReplyTo(null)}
          editing={editing}
          onCancelEdit={() => setEditing(null)}
          onEdited={(m) => convo.merge([m])}
          onSing={() => setSinging(true)}
        />
      ) : null}

      {/* A message's reactions, Reply, Copy and Delete. */}
      <BottomSheet open={!!acting} onClose={() => setActing(null)} title={acting?.sender_id === me ? 'Your message' : `${acting?.sender_name ?? 'A message'}`}>
        {acting ? (
          <View style={{ gap: 12 }}>
            {!acting.deleted ? (
              <View style={styles.reactRow}>
                {REACTIONS.map((e) => {
                  const mine = acting.reactions.some((r) => r.emoji === e && r.mine);
                  return (
                    <Pressable
                      key={e}
                      onPress={() => void react(acting, e, mine)}
                      accessibilityRole="button"
                      accessibilityLabel={mine ? `Take away ${e}` : `React ${e}`}
                      style={[styles.reactButton, { backgroundColor: mine ? colors.accentTint : colors.board }]}
                    >
                      <Text style={styles.reactEmoji}>{e}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            <View style={styles.actions}>
              {!acting.deleted && d?.can_post ? (
                <Button
                  small
                  kind="ghost"
                  label="Reply"
                  onPress={() => {
                    setEditing(null);
                    setReplyTo(acting);
                    setActing(null);
                  }}
                />
              ) : null}
              {!acting.deleted && acting.sender_id === me && acting.kind !== 'voice' && d?.can_post ? (
                <Button
                  small
                  kind="ghost"
                  label="Edit"
                  onPress={() => {
                    setReplyTo(null);
                    setEditing(acting);
                    setActing(null);
                  }}
                />
              ) : null}
              {!acting.deleted && acting.body && Platform.OS === 'web' ? <Button small kind="ghost" label="Copy" onPress={() => copy(acting)} /> : null}
              {canDelete(acting) && !deleting ? <Button small kind="ghost" label="Delete" onPress={() => setDeleting(true)} /> : null}
            </View>
            {deleting ? (
              <View style={{ gap: 8 }}>
                <Text style={styles.sub}>{acting.sender_id === me ? 'Delete it for everyone?' : `Delete ${acting.sender_name ?? 'their'}’s message for everyone? (As a leader you can.)`}</Text>
                <View style={styles.actions}>
                  <Button small kind="danger" label="Delete for everyone" onPress={() => void remove(acting)} />
                  <Button small kind="ghost" label="Keep it" onPress={() => setDeleting(false)} />
                </View>
              </View>
            ) : null}
            {actionError ? <ErrorText message={actionError} /> : null}
          </View>
        ) : null}
      </BottomSheet>

      {/* Who's in it; in the group chat, a leader keeps it to leaders. */}
      <BottomSheet open={info} onClose={() => setInfo(false)} title={title} subtitle={sub}>
        <View style={{ gap: 10 }}>
          {d?.kind === 'group' && d.can_moderate ? (
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.switchTitle}>Only leaders can post</Text>
                <Text style={styles.sub}>Members still read it, and write in their part’s chat or to a leader.</Text>
              </View>
              <Switch
                value={d.leaders_only}
                onValueChange={(on) =>
                  void api
                    .setLeadersOnly(chatId, on)
                    .then(() => queryClient.invalidateQueries({ queryKey: ['chat', chatId] }))
                    .catch((e: unknown) => setActionError(e instanceof Error ? e.message : 'That didn’t change.'))
                }
                accessibilityLabel="Only leaders can post"
              />
            </View>
          ) : null}
          {(d?.people ?? []).map((p) => (
            <View key={p.id} style={styles.person}>
              <Avatar name={p.name} part={p.part} photo={p.avatar_key ? avatarUrl(p.avatar_key) : null} size={34} />
              <Text style={styles.personName} numberOfLines={1}>
                {p.name}
                {p.id === me ? ' (you)' : ''}
              </Text>
              <Text style={styles.sub}>{[p.part ? partName(p.part) : null, p.role === 'leader' ? 'Leader' : p.role === 'part_leader' ? 'Part leader' : null].filter(Boolean).join(' · ')}</Text>
            </View>
          ))}
        </View>
      </BottomSheet>

      {d ? <SingSheet open={singing} onClose={() => setSinging(false)} groupId={d.group_id} myPart={d.my_part} chatId={chatId} /> : null}

      <Modal visible={!!photo} transparent animationType="fade" onRequestClose={() => setPhoto(null)}>
        <Pressable style={styles.viewer} onPress={() => setPhoto(null)} accessibilityRole="button" accessibilityLabel="Close the photo">
          {photo ? <Image source={{ uri: photo, headers }} cachePolicy="disk" style={styles.full} contentFit="contain" /> : null}
          <View style={styles.close}>
            <CloseIcon color="#FFFFFF" size={18} />
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.sand },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  title: { fontFamily: fonts.heavy, fontSize: 18, color: colors.ink },
  sub: { fontFamily: fonts.body, fontSize: 12.5, color: colors.muted },
  empty: { padding: 24, transform: [{ scaleY: -1 }] },
  emptyText: { fontFamily: fonts.body, fontSize: 14, color: colors.muted, textAlign: 'center' },
  day: { alignItems: 'center', marginVertical: 8 },
  dayText: { fontFamily: fonts.bold, fontSize: 12, color: colors.muted, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: 'hidden' },
  reactRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  reactButton: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  reactEmoji: { fontSize: 22 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 6 },
  switchTitle: { fontFamily: fonts.heavy, fontSize: 15, color: colors.ink },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  personName: { flex: 1, fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' },
  full: { width: '100%', height: '100%' },
  close: { position: 'absolute', top: 20, right: 20, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
}));
