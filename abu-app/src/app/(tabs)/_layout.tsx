/**
 * The tabs: Home, Songs, Chats, Group, Me (docs/app-plan.md; Chats since 29 November 2026, with how many messages
 * are unread). The Schedule left the bar on 30 November 2026, at the owner's word ("bringing back the profile… and
 * removing the set list from the navbar"): it's a page of its own (src/app/schedule.tsx), opened from Home's "Coming
 * up" and the top of the Group tab. In a bar like Suno's
 * (src/components/tab-bar.tsx). Add a song's "+" floats on the Songs tab.
 * Without a group, Schedule reads "Setlists" and Group reads "Groups".
 * People who are neither signed in nor looking around go to the welcome screen.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, Tabs } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { api } from '@/api/client';
import { useLiveConnection, useLiveEvents } from '@/chat/live';
import { flush, startOutbox } from '@/chat/outbox';
import { openNotificationTaps, refreshSubscription } from '@/chat/push';
import { ChatIcon, HomeIcon, PeopleIcon, PersonIcon, SongsIcon } from '@/components/icons';
import { TabBar } from '@/components/tab-bar';
import { useSession } from '@/state/session';
import { useColors } from '@/theme/theme';

export default function TabsLayout() {
  const colors = useColors();
  const { status, lookingAround, group, groups } = useSession();
  const queryClient = useQueryClient();
  const signedIn = status === 'signedIn';
  const inAGroup = signedIn && groups.some((g) => g.type !== 'personal' && g.status === 'active');
  // While the app is open: the live connection to the group shown, and the unread count for the Chats tab.
  useLiveConnection(signedIn && group && group.type !== 'personal' ? group.id : null);
  const unread = useQuery({ queryKey: ['chats-unread'], queryFn: api.unread, enabled: inAGroup, refetchInterval: 60_000 });
  useLiveEvents((e) => {
    if (e.type === 'message' || e.type === 'deleted' || e.type === 'reconnected') void queryClient.invalidateQueries({ queryKey: ['chats-unread'] });
    // Back in touch: anything written meanwhile goes now.
    if (e.type === 'reconnected') void flush();
  });
  // Messages written without a connection are sent as soon as there's one.
  useEffect(() => (signedIn ? startOutbox() : undefined), [signedIn]);
  useEffect(() => {
    if (signedIn) void refreshSubscription();
  }, [signedIn]);
  // On a phone's own app, a notification tapped opens its chat.
  useEffect(() => (signedIn ? openNotificationTaps() : undefined), [signedIn]);
  if (status === 'loading') return <View style={{ flex: 1, backgroundColor: colors.sand }} />;
  if (status === 'signedOut' && !lookingAround) return <Redirect href="/welcome" />;

  const personal = !group || group.type === 'personal';
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.sand } }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color }) => <HomeIcon color={color} /> }} />
      <Tabs.Screen name="songs" options={{ title: 'Songs', tabBarIcon: ({ color }) => <SongsIcon color={color} /> }} />
      <Tabs.Screen
        name="chats"
        options={{
          title: 'Chats',
          // Always there (it explains itself to someone in no group): a tab hidden while the groups load sends anyone
          // opening /chats, as a notification does, away from it.
          tabBarBadge: unread.data?.total ? (unread.data.total > 99 ? '99+' : unread.data.total) : undefined,
          tabBarIcon: ({ color }) => <ChatIcon color={color} />,
        }}
      />
      <Tabs.Screen name="group" options={{ title: personal ? 'Groups' : 'Group', tabBarIcon: ({ color }) => <PeopleIcon color={color} /> }} />
      <Tabs.Screen name="me" options={{ title: 'Me', tabBarIcon: ({ color }) => <PersonIcon color={color} /> }} />
    </Tabs>
  );
}
