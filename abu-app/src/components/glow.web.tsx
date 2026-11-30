/**
 * The main buttons' movement (the owner's choice, 30 November 2026, "Glow 2": "the colours drifting across the
 * button while a soft glow swells and fades"), in a browser: CSS animations, which the browser runs on its own
 * (no JavaScript each frame, so cheap phones keep scrolling smoothly). Still for anyone whose phone asks for less
 * motion. Phones' own app: glow.tsx.
 */
import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useId } from 'react';

// React Native for the web takes CSS animations in a style (animationKeyframes and the rest), which its types leave out.
const css = (style: Record<string, unknown>) => style as ViewStyle;

const styles = StyleSheet.create({
  glow: css({
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 999,
    pointerEvents: 'none',
    boxShadow: '0 0 22px 4px rgba(218,47,110,0.45), 0 8px 26px -4px rgba(209,70,23,0.6)',
  }),
  glowSmall: css({ boxShadow: '0 0 16px 2px rgba(218,47,110,0.42), 0 6px 18px -4px rgba(209,70,23,0.55)' }),
  breathe: css({
    animationKeyframes: [{ '0%': { opacity: 0.15 }, '100%': { opacity: 1 } }],
    animationDuration: '1.3s',
    animationDirection: 'alternate',
    animationIterationCount: 'infinite',
    animationTimingFunction: 'ease-in-out',
  }),
  still: { opacity: 0.6 },
  clip: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: 999, overflow: 'hidden', pointerEvents: 'none' },
  wide: { position: 'absolute', top: 0, bottom: 0, left: 0, width: '200%' },
  spin: css({
    animationKeyframes: [{ '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } }],
    animationIterationCount: 'infinite',
    animationTimingFunction: 'linear',
  }),
  drift: css({
    animationKeyframes: [{ '0%': { transform: 'translateX(0%)' }, '100%': { transform: 'translateX(-50%)' } }],
    animationDuration: '2s',
    animationDirection: 'alternate',
    animationIterationCount: 'infinite',
    animationTimingFunction: 'ease-in-out',
  }),
});

/** Turns what's in it round and round, once each `duration` ms (the tab bar's "+" ring: music-ring.tsx). */
export function Spin({ duration, children }: { duration: number; children: ReactNode }) {
  const reduce = useReducedMotion();
  return <View style={[StyleSheet.absoluteFill, !reduce && styles.spin, !reduce && css({ animationDuration: `${duration}ms` })]}>{children}</View>;
}

/** A soft glow round a main button that swells and fades. Put it first inside the button (which mustn't clip). */
export function ButtonGlow({ small }: { small?: boolean }) {
  const reduce = useReducedMotion();
  return <View style={[styles.glow, small && styles.glowSmall, reduce ? styles.still : styles.breathe]} />;
}

/** The main buttons' orange-and-pink fill, drifting across the button. Rounded and clipped itself. */
export function DriftFill({ from, to, still }: { from: string; to: string; still?: boolean }) {
  const reduce = useReducedMotion();
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={styles.clip}>
      <View style={[styles.wide, !reduce && !still && styles.drift]}>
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
      </View>
    </View>
  );
}
