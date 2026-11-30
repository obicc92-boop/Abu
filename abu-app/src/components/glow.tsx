/**
 * The main buttons' movement (the owner's choice, 30 November 2026, "Glow 2": "the colours drifting across the
 * button while a soft glow swells and fades") on phones' own app, on the phone's animation thread (Reanimated).
 * Still for anyone whose phone asks for less motion. A browser's: glow.web.tsx.
 */
import { useEffect, useId, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

const styles = StyleSheet.create({
  glow: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 999,
    backgroundColor: '#D14617',
    boxShadow: '0px 0px 22px 4px rgba(218,47,110,0.45), 0px 8px 26px -4px rgba(209,70,23,0.6)',
  },
  glowSmall: { boxShadow: '0px 0px 16px 2px rgba(218,47,110,0.42), 0px 6px 18px -4px rgba(209,70,23,0.55)' },
  clip: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: 999, overflow: 'hidden' },
  wide: { position: 'absolute', top: 0, bottom: 0, left: 0, width: '200%' },
});

/** Turns what's in it round and round, once each `duration` ms (the tab bar's "+" ring: music-ring.tsx). */
export function Spin({ duration, children }: { duration: number; children: ReactNode }) {
  const reduce = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    turn.set(withRepeat(withTiming(360, { duration, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(turn);
  }, [turn, reduce, duration]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}

/** A soft glow round a main button that swells and fades. Put it first inside the button (which mustn't clip). */
export function ButtonGlow({ small }: { small?: boolean }) {
  const reduce = useReducedMotion();
  const a = useSharedValue(reduce ? 0.6 : 0.15);
  useEffect(() => {
    if (reduce) return;
    a.set(withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(a);
  }, [a, reduce]);
  const style = useAnimatedStyle(() => ({ opacity: a.get() }));
  return <Animated.View pointerEvents="none" style={[styles.glow, small && styles.glowSmall, style]} />;
}

/** The main buttons' orange-and-pink fill, drifting across the button. Rounded and clipped itself. */
export function DriftFill({ from, to, still }: { from: string; to: string; still?: boolean }) {
  const reduce = useReducedMotion();
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const width = useSharedValue(0);
  const p = useSharedValue(0);
  useEffect(() => {
    if (reduce || still) return;
    p.set(withRepeat(withTiming(1, { duration: 2000, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(p);
  }, [p, reduce, still]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: -p.get() * width.get() }] }));
  return (
    <View pointerEvents="none" style={styles.clip} onLayout={(e) => width.set(e.nativeEvent.layout.width)}>
      <Animated.View style={[styles.wide, style]}>
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={`d${id}`} x1="0" y1="0" x2="1" y2="0.2">
              <Stop offset="0" stopColor={from} />
              <Stop offset="0.25" stopColor={to} />
              <Stop offset="0.5" stopColor={from} />
              <Stop offset="0.75" stopColor={to} />
              <Stop offset="1" stopColor={from} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#d${id})`} />
        </Svg>
      </Animated.View>
    </View>
  );
}
