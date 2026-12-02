/**
 * The tabs: Home, Songs, the "+" in the middle (the Create sheet: src/components/create-sheet.tsx), Group and Me
 * (docs/app-plan.md; the owner's wishes, 30 November 2026). The Schedule left the bar that day ("removing the set
 * list from the navbar") for a page of its own (src/app/schedule.tsx), opened from Home's "Coming up" and the top of
 * the Group tab; then Chats did ("the plus button… at the center of the nav bar… move the chats into the group with
 * a chat floating button"): src/app/chats.tsx, opened from the Group tab's floating chat button, with how many
 * messages are unread on the Group tab's icon. In a bar like Suno's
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
import { HomeIcon, PeopleIcon, PersonIcon, SongsIcon } from '@/components/icons';
import { TabBar } from '@/components/tab-bar';
import { Avatar } from '@/components/ui';
import { useSession } from '@/state/session';
import { useColors } from '@/theme/theme';

export default function TabsLayout() {
  const colors = useColors();
  const { status, lookingAround, group, groups, profile, admin } = useSession();
  const queryClient = useQueryClient();
  const signedIn = status === 'signedIn';
  const inAGroup = signedIn && groups.some((g) => g.type !== 'personal' && g.status === 'active');
  // While the app is open: the live connection to the group shown, and the unread count (on the Group tab's icon).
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
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color, focused }) => <HomeIcon color={color} filled={focused} /> }} />
      <Tabs.Screen name="songs" options={{ title: 'Songs', tabBarIcon: ({ color, focused }) => <SongsIcon color={color} filled={focused} /> }} />
      <Tabs.Screen
        name="group"
        options={{
          title: personal ? 'Groups' : 'Group',
          // New messages show here, from anywhere in the app: the chats are on the Group tab.
          tabBarBadge: unread.data?.total ? (unread.data.total > 99 ? '99+' : unread.data.total) : undefined,
          tabBarIcon: ({ color, focused }) => <PeopleIcon color={color} filled={focused} />,
        }}
      />
      <Tabs.Screen
        name="me"
        options={{
          // "Profile" (the owner's word, 30 November 2026; it was "Me"), with your own picture, or your initials.
          title: 'Profile',
          // Songs waiting for an admin.
          tabBarBadge: admin?.waiting ? admin.waiting : undefined,
          tabBarIcon: ({ color, focused }) =>
            signedIn && profile ? (
              <View style={{ borderRadius: 14, borderWidth: 2, borderColor: focused ? colors.ink : 'transparent' }}>
                <Avatar name={profile.display_name} part={group?.part} size={22} photo={profile.avatar_key} />
              </View>
            ) : (
              <PersonIcon color={color} filled={focused} />
            ),
        }}
      />
    </Tabs>
  );
}
