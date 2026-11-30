/**
 * The ring round the tab bar's "+" (the owner's choice, 30 November 2026, "C": "a ring of the music's colours"): gold,
 * the main orange and pink, the tenors' green and the basses' blue, all the way round like a colour wheel, turning
 * slowly (`Spin`, glow.tsx / glow.web.tsx; still for anyone whose phone asks for less motion), with a thin gap of the
 * bar's own colour between it and the button. Drawn in arcs, as an svg has no colour-wheel fill.
 */
import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { brand, partColors } from '@/theme/tokens';

import { Spin } from './glow';

/** Round the ring, clockwise from the top. */
const STOPS = [brand.gold, brand.orange, brand.pink, partColors.B, partColors.T, brand.gold];
const SEGMENTS = 72;

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function mix(a: string, b: string, t: number): string {
  const [x, y] = [hex(a), hex(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`;
}
/** The ring's colour at a fraction of the way round. */
function colourAt(f: number): string {
  const p = f * (STOPS.length - 1);
  const i = Math.min(STOPS.length - 2, Math.floor(p));
  return mix(STOPS[i], STOPS[i + 1], p - i);
}

/**
 * Fills its parent's box plus `reach` all round: a button `size` across gets a ring `width` thick, `gap` away from
 * its edge, on a disc of `ground` (the bar's colour) so the gap reads as space.
 */
export function MusicRing({ size, width = 3, gap = 3, ground }: { size: number; width?: number; gap?: number; ground: string }) {
  const reach = gap + width;
  const box = size + reach * 2;
  const c = box / 2;
  const r = size / 2 + gap + width / 2;
  const arcs = useMemo(
    () =>
      Array.from({ length: SEGMENTS }, (_, k) => {
        // Each a little past the next, so no seams show.
        const a0 = (k / SEGMENTS) * 2 * Math.PI - Math.PI / 2;
        const a1 = ((k + 1.15) / SEGMENTS) * 2 * Math.PI - Math.PI / 2;
        const p = (a: number) => `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
        return { d: `M ${p(a0)} A ${r} ${r} 0 0 1 ${p(a1)}`, colour: colourAt((k + 0.5) / SEGMENTS) };
      }),
    [c, r],
  );
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: -reach, left: -reach, width: box, height: box }}>
      <Svg width={box} height={box} style={{ position: 'absolute' }}>
        <Circle cx={c} cy={c} r={size / 2 + gap} fill={ground} />
      </Svg>
      <Spin duration={4500}>
        <Svg width={box} height={box}>
          {arcs.map((a, k) => (
            <Path key={k} d={a.d} stroke={a.colour} strokeWidth={width} fill="none" />
          ))}
        </Svg>
      </Spin>
    </View>
  );
}
