/**
 * Chats (owner's request, 29 November 2026: "most of the communication would be inside the app"): the group shown's
 * group chat, your part's chat (a leader sees every part's), and your direct chats, each with its last message and
 * how many are unread; "New message" to write to someone in the group; and turning on notifications. A page of its
 * own since 30 November 2026 (it was a tab): opened from the chat button floating on the Group tab (whose icon in the
 * bar shows how many are unread), the Create sheet's New message (?write=1 opens New message), and notifications.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { api, avatarUrl, type ChatSummary } from '@/api/client';
import { BottomSheet } from '@/components/bottom-sheet';
import { Avatar, Body, Button, Card, ErrorText, Loading, Page, TopBar } from '@/components/ui';
import { directChatId } from '@/chat/ids';
import { useLiveEvents } from '@/chat/live';
import { notificationsState, turnOnNotifications, type NotificationsState } from '@/chat/push';
import { dayKey, fmtDate, fmtTime } from '@/lib/dates';
import { partName, partPlural } from '@/solfa';
import { useSession } from '@/state/session';
import { makeStyles, useColors, usePartInk } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

const openChat = (chatId: string) => router.push({ pathname: '/chat/[id]', params: { id: chatId } });

function when(iso: string): string {
  const d = new Date(iso);
  return dayKey(d) === dayKey() ? fmtTime(d) : dayKey(d) === dayKey(new Date(Date.now() - 864e5)) ? 'Yesterday' : fmtDate(d);
}

function preview(c: ChatSummary): string {
  const l = c.last;
  if (!l) return c.kind === 'group' ? 'The whole choir’s chat' : c.kind === 'part' ? `The ${partPlural(c.part ?? '')}, with the leaders` : '';
  const who = l.mine ? 'You: ' : c.kind !== 'direct' && l.sender_name ? `${l.sender_name.split(' ')[0]}: ` : '';
  const what = l.deleted ? 'A deleted message' : l.kind === 'voice' ? '🎤 Voice message' : l.kind === 'singing' ? '🎶 Singing their part' : l.kind === 'photo' ? `📷 ${l.body || 'Photo'}` : l.body;
  return `${who}${what}`;
}

export default function ChatsScreen() {
  const s = useSession();
  const styles = useStyles();
  const queryClient = useQueryClient();
  const group = s.group && s.group.type !== 'personal' ? s.group : null;
  const chats = useQuery({ queryKey: ['chats', group?.id], queryFn: () => api.chats(group!.id), enabled: !!group && s.status === 'signedIn', refetchInterval: 60_000 });
  const { write } = useLocalSearchParams<{ write?: string }>();
  const [writing, setWriting] = useState(write === '1');
  useLiveEvents((e) => {
    if (e.type === 'message' || e.type === 'deleted' || e.type === 'reconnected') void queryClient.invalidateQueries({ queryKey: ['chats', group?.id] });
  });

  if (s.status !== 'signedIn') {
    return (
      <Page>
        <TopBar back title="Chats" />
        <Body muted>Sign in to talk with your choir: the group chat, your part’s chat and messages to one another.</Body>
        <Button label="Sign in" onPress={() => router.push('/auth')} />
      </Page>
    );
  }
  if (!group) {
    return (
      <Page>
        <TopBar back title="Chats" />
        <Card>
          <Body>Chats are for groups: your choir’s chat, your part’s, and messages to one another. Join a group, or start one.</Body>
          <View style={styles.row}>
            <Button small label="Join a group" onPress={() => router.push('/join')} />
            <Button small kind="ghost" label="Start a group" onPress={() => router.push('/create-group')} />
          </View>
        </Card>
      </Page>
    );
  }
  return (
    <Page>
      <TopBar back title="Chats" subtitle={group.name} right={<Button small label="New message" onPress={() => setWriting(true)} />} />
      <Notifications />
      {chats.isPending ? <Loading /> : null}
      {chats.error ? <ErrorText message={chats.error.message} /> : null}
      <View style={styles.list}>
        {(chats.data ?? []).map((c) => (
          <ChatRow key={c.id} chat={c} />
        ))}
      </View>
      <NewMessage open={writing} onClose={() => setWriting(false)} groupId={group.id} />
    </Page>
  );
}

function ChatRow({ chat: c }: { chat: ChatSummary }) {
  const styles = useStyles();
  const colors = useColors();
  const partInk = usePartInk();
  const name = c.kind === 'part' ? partPlural(c.part ?? c.name) : c.name;
  return (
    <Pressable onPress={() => openChat(c.id)} accessibilityRole="button" accessibilityLabel={`${name}${c.unread ? `, ${c.unread} unread` : ''}${c.mentioned ? ', you were mentioned' : ''}`} style={({ pressed }) => [styles.chat, pressed && { backgroundColor: colors.board }]}>
      {c.kind === 'direct' && c.other ? (
        <Avatar name={c.other.name} part={c.other.part} photo={c.other.avatar_key ? avatarUrl(c.other.avatar_key) : null} size={48} />
      ) : (
        <View style={[styles.badgeIcon, { backgroundColor: c.kind === 'part' && c.part ? partInk(c.part) : colors.primary }]}>
          <Text style={[styles.badgeLetter, { color: colors.onPrimary }]}>{c.kind === 'part' ? partName(c.part ?? '?').slice(0, 1) : c.name.slice(0, 1)}</Text>
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={styles.top}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          {c.last ? <Text style={[styles.time, c.unread ? { color: colors.primary } : null]}>{when(c.last.created_at)}</Text> : null}
        </View>
        <View style={styles.top}>
          <Text style={[styles.preview, c.unread ? { color: colors.ink } : null]} numberOfLines={1}>
            {c.leaders_only && !c.last ? 'Only leaders post here' : preview(c)}
          </Text>
          {c.mentioned ? (
            <View style={[styles.unread, { backgroundColor: colors.accentTint, borderWidth: 1, borderColor: colors.primary }]} accessibilityLabel="You were mentioned">
              <Text style={[styles.unreadText, { color: colors.primary }]}>@</Text>
            </View>
          ) : null}
          {c.unread ? (
            <View style={[styles.unread, { backgroundColor: colors.primary }]}>
              <Text style={[styles.unreadText, { color: colors.onPrimary }]}>{c.unread > 99 ? '99+' : c.unread}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

/** Someone in the group to write to. */
function NewMessage({ open, onClose, groupId }: { open: boolean; onClose(): void; groupId: string }) {
  const styles = useStyles();
  const s = useSession();
  const members = useQuery({ queryKey: ['members', groupId], queryFn: () => api.members(groupId), enabled: open });
  const me = s.profile?.id;
  const people = (members.data ?? []).filter((m) => m.status === 'active' && m.user_id !== me).sort((a, b) => a.display_name.localeCompare(b.display_name));
  return (
    <BottomSheet open={open} onClose={onClose} title="New message" subtitle="To someone in your group">
      {members.isPending ? <Loading /> : null}
      {people.map((m) => (
        <Pressable
          key={m.user_id}
          onPress={() => {
            onClose();
            if (me) openChat(directChatId(groupId, me, m.user_id));
          }}
          accessibilityRole="button"
          accessibilityLabel={`Message ${m.display_name}`}
          style={styles.person}
        >
          <Avatar name={m.display_name} part={m.part} photo={m.avatar_key ? avatarUrl(m.avatar_key) : null} size={38} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{m.display_name}</Text>
            <Text style={styles.preview}>{[m.part ? partName(m.part) : null, m.role === 'leader' ? 'Leader' : m.role === 'part_leader' ? 'Part leader' : null].filter(Boolean).join(' · ')}</Text>
          </View>
        </Pressable>
      ))}
      {members.data && !people.length ? <Body muted>Nobody else is in the group yet. Invite them from the Group tab.</Body> : null}
    </BottomSheet>
  );
}

/** Turning on notifications of new messages, once, at the top of the chats. */
function Notifications() {
  const styles = useStyles();
  const [state, setState] = useState<NotificationsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void notificationsState().then(setState);
  }, []);
  if (!state || state === 'on' || state === 'unsupported') return null;
  return (
    <Card tone="sand">
      <Text style={styles.cardTitle}>Know when someone writes</Text>
      {state === 'needs-install' ? (
        <Body muted>On an iPhone, notifications come once SolfaScores is on your Home Screen: tap Share, then “Add to Home Screen”, and open it from there.</Body>
      ) : state === 'blocked' ? (
        <Body muted>Notifications are blocked for SolfaScores. Allow them in your browser’s settings for this site (the padlock by the address).</Body>
      ) : (
        <>
          <Body muted>Get a notification for new messages, even when SolfaScores is closed.</Body>
          <Button
            small
            label="Turn on notifications"
            busy={busy}
            onPress={() => {
              setBusy(true);
              setError(null);
              void turnOnNotifications()
                .then(() => setState('on'))
                .catch((e: unknown) => setError(e instanceof Error ? e.message : 'They didn’t turn on.'))
                .finally(() => setBusy(false));
            }}
            style={{ alignSelf: 'flex-start' }}
          />
        </>
      )}
      {error ? <ErrorText message={error} /> : null}
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  list: { marginHorizontal: -16 },
  chat: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  badgeIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  badgeLetter: { fontFamily: fonts.display, fontSize: 21 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontFamily: fonts.heavy, fontSize: 16, color: colors.ink },
  time: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  preview: { flex: 1, fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  unread: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  unreadText: { fontFamily: fonts.heavy, fontSize: 12 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  cardTitle: { fontFamily: fonts.heavy, fontSize: 15.5, color: colors.ink },
}));
