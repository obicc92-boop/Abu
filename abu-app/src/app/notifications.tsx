/**
 * Notifications, under the bell at the top of Home (the owner's request, 30 November 2026: "on top of that homepage
 * where the profile is, you can put the notification icon there"): turning them on for this phone; new messages and,
 * for an admin, songs waiting; then the last 30 days' alerts (abu-api/src/alerts.ts): leaders' notices, changes to
 * songs waiting for you, yours put in or said no to. Opening it marks them seen (the bell's count goes); the new ones
 * keep a dot until you leave.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';

import { api, type AlertItem } from '@/api/client';
import { AppTile, type TileKind } from '@/components/app-tiles';
import { ChevronIcon } from '@/components/icons';
import { PushCard } from '@/components/push-card';
import { Body, Card, ErrorText, Loading, Page, TopBar } from '@/components/ui';
import { fmtTime, postedText } from '@/lib/dates';
import { useSession } from '@/state/session';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

const TILE: Record<AlertItem['kind'], TileKind> = { notice: 'notice', song: 'write', general: 'message' };

export default function NotificationsScreen() {
  const styles = useStyles();
  const colors = useColors();
  const s = useSession();
  const queryClient = useQueryClient();
  const signedIn = s.status === 'signedIn';
  const alerts = useQuery({ queryKey: ['alerts'], queryFn: api.alerts, enabled: signedIn });
  const choir = s.group && s.group.type !== 'personal' && s.group.status === 'active' ? s.group : null;
  const unread = useQuery({ queryKey: ['chats-unread'], queryFn: api.unread, enabled: signedIn && !!choir }).data?.total ?? 0;
  // Seen once they've loaded here: the bell's count goes; this page keeps showing which were new.
  const seen = useRef(false);
  useEffect(() => {
    if (seen.current || !alerts.data?.unread) return;
    seen.current = true;
    void api
      .readAlerts()
      .then(() => queryClient.invalidateQueries({ queryKey: ['alerts'], refetchType: 'none' }))
      .catch(() => {});
  }, [alerts.data, queryClient]);

  if (s.status === 'signedOut') return <Redirect href="/welcome" />;
  const list = alerts.data?.alerts ?? [];
  return (
    <Page>
      <TopBar back title="Notifications" />
      <PushCard />
      {unread ? <Row tile="message" title={`${unread} new ${unread === 1 ? 'message' : 'messages'}`} body={choir ? `In ${choir.name}’s chats` : 'In your chats'} onPress={() => router.push('/chats')} fresh /> : null}
      {s.admin?.waiting ? (
        <Row tile="library" title={`${s.admin.waiting} ${s.admin.waiting === 1 ? 'song waits' : 'songs wait'} for you`} body="Songs shared with everyone, to put live or say no to" onPress={() => router.push('/admin')} fresh />
      ) : null}
      {alerts.isPending ? <Loading /> : null}
      {alerts.error ? <ErrorText message={alerts.error.message} /> : null}
      {list.map((a) => (
        <Row
          key={a.id}
          tile={TILE[a.kind] ?? 'message'}
          title={a.title}
          body={a.body}
          when={postedText(a.created_at) === 'today' ? fmtTime(a.created_at) : postedText(a.created_at)}
          fresh={!a.read}
          onPress={() => router.push(a.url as never)}
        />
      ))}
      {alerts.data && !list.length && !unread && !s.admin?.waiting ? (
        <Card style={{ alignItems: 'center', paddingVertical: 24, gap: 6 }}>
          <Text style={styles.emptyTitle}>Nothing new</Text>
          <Body muted style={{ textAlign: 'center' }}>Your leaders’ notices and changes to your choir’s songs show here.</Body>
        </Card>
      ) : null}
      <View style={{ height: 8 }} />
      <Text style={[styles.foot, { color: colors.muted }]}>Kept for 30 days.</Text>
    </Page>
  );
}

function Row({ tile, title, body, when, fresh, onPress }: { tile: TileKind; title: string; body: string; when?: string; fresh?: boolean; onPress: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${fresh ? 'New: ' : ''}${title}. ${body}`} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.board }]}>
      <View style={styles.tile}>
        <AppTile kind={tile} radius={14} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={styles.top}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          {when ? <Text style={styles.when}>{when}</Text> : null}
        </View>
        <Text style={styles.body} numberOfLines={2}>
          {body}
        </Text>
      </View>
      {fresh ? <View style={[styles.dot, { backgroundColor: colors.primary }]} /> : <ChevronIcon color={colors.faint} size={16} />}
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  tile: { width: 44, height: 44 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontFamily: fonts.heavy, fontSize: 15, color: colors.ink },
  when: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  body: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 18, color: colors.muted },
  dot: { width: 10, height: 10, borderRadius: 5 },
  emptyTitle: { fontFamily: fonts.heavy, fontSize: 16, color: colors.ink },
  foot: { fontFamily: fonts.body, fontSize: 12, textAlign: 'center' },
}));
