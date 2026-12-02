/**
 * The tabs' bar, as on Suno (owner's request, 21 November 2026, from Suno's screens): the tab you're on has its
 * icon drawn solid and its name in black, nothing round it (the owner, 2 December 2026, with TikTok's bar: "only
 * highlight inside the icon and not outside it"; it had been white in a black pill). The names stay small under the icons, for choir members finding their way on a cheap phone. The
 * song playing sits over them (`MiniPlayer`). In the middle, a round gradient "+" opens the Create sheet
 * (src/components/create-sheet.tsx; the owner's wish, 30 November 2026: it was here first, then floated on the Songs
 * tab from 21 November), round and raised a little over the bar in the app's orange-to-pink, as the floating one
 * was, its colours drifting as the main buttons' do, with a gold edge that has a glint travelling round it
 * (gold-ring.tsx) and a gold star twinkling now and then where the + crosses; no ring outside it and no glow (the
 * owner's word).
 */
import type { Tabs } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { Pressable, Text, View } from 'react-native';

import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { CreateSheet } from './create-sheet';
import { DriftFill, Twinkle } from './glow';
import { GoldRing } from './gold-ring';
import { PlusIcon } from './icons';
import { MiniPlayer } from './mini-player';

type BarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: BarProps) {
  const styles = useStyles();
  const colors = useColors();
  const [creating, setCreating] = useState(false);
  const tabs = state.routes.map((route, index) => {
    const { options } = descriptors[route.key];
    // A tab left out for now (Chats, for someone in no group).
    if ((options as { href?: string | null }).href === null) return null;
    const focused = index === state.index;
    const label = typeof options.title === 'string' ? options.title : route.name;
    const press = () => {
      const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) navigateToTab(route.key);
    };
    return (
      <Pressable
        key={route.key}
        onPress={press}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={label}
        style={styles.tab}
        hitSlop={4}
      >
        <View style={styles.pill}>
          {options.tabBarIcon?.({ focused, color: focused ? colors.ink : colors.muted, size: 22 })}
          {/* How many are unread (Chats). */}
          {options.tabBarBadge !== undefined ? (
            <View style={[styles.badge, { backgroundColor: colors.primary, borderColor: colors.sand }]}>
              <Text style={[styles.badgeText, { color: colors.onPrimary }]}>{String(options.tabBarBadge)}</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.label, focused && styles.labelOn]} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
    );
  });
  // The "+" after the first two tabs, in the middle of five.
  const create = (
    <View key="create" style={styles.tab}>
      <Pressable
        onPress={() => setCreating(true)}
        accessibilityRole="button"
        accessibilityLabel="Create: add a song, sing your part or write a message"
        hitSlop={6}
        style={({ pressed }) => [styles.plus, { boxShadow: `0 10px 26px ${colors.primary}66` }, pressed && { transform: [{ scale: 0.94 }] }]}
      >
        {/* A gold edge with a glint travelling round it, and a star twinkling where the + crosses (the owner's choices,
            30 November 2026: design D, with B's travelling glint on its edge; no ring outside it, no glow). */}
        <DriftFill from={colors.primary} to={colors.primary2} />
        <GoldRing size={56} />
        <View pointerEvents="none" style={styles.goldEdgeInner} />
        {/* In a view of its own, so it sits over the gradient (on the web an svg alone is drawn under it). */}
        <View>
          <PlusIcon color={colors.onPrimary} size={28} />
        </View>
        <Twinkle size={18} />
      </Pressable>
    </View>
  );
  const shown = tabs.filter(Boolean);
  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 5) }]}>
      <MiniPlayer />
      <View style={styles.bar} accessibilityRole="tablist">
        {[...shown.slice(0, 2), create, ...shown.slice(2)]}
      </View>
      <CreateSheet open={creating} onClose={() => setCreating(false)} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { backgroundColor: colors.sand, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 5 },
  bar: { flexDirection: 'row', alignItems: 'center' },
  // The name right under its icon (the owner's report, 30 November 2026: too much space between them), so the bar is lower.
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 1, minHeight: 44 },
  // Where the icon sits (and its badge, at its corner).
  pill: { width: 50, height: 26, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 13, color: colors.muted },
  labelOn: { fontFamily: fonts.heavy, color: colors.ink },
  // Round and raised a little over the bar, as the "+" that floated on the Songs tab was (the owner's wish).
  plus: { width: 56, height: 56, borderRadius: 28, marginTop: -20, alignItems: 'center', justifyContent: 'center' },
  goldEdgeInner: { position: 'absolute', top: 3.5, right: 3.5, bottom: 3.5, left: 3.5, borderRadius: 24.5, borderWidth: 1, borderColor: 'rgba(176,118,18,0.5)' },
  badge: { position: 'absolute', top: -5, right: 2, minWidth: 18, height: 18, borderRadius: 9, borderWidth: 2, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: fonts.heavy, fontSize: 10, lineHeight: 12 },
}));
