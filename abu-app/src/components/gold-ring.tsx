/**
 * The gold edge of the tab bar's "+" (the owner, 30 November 2026: the ring "inside", the button's own edge, with
 * B's "bright glint travelling slowly around it", and no ring outside): deep and bright gold with one pale glint,
 * turning once every 3.2 s so the glint travels round (`Spin`, glow.tsx / glow.web.tsx; still for anyone whose phone
 * asks for less motion). Drawn in arcs, as an svg has no colour-wheel fill.
 */
import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Spin } from './glow';

/** Round the ring, clockwise from the top, by degree: deep gold, gold, the glint, gold, deep gold. */
const STOPS: [number, string][] = [
  [0, '#B07612'],
  [60, '#E6A325'],
  [100, '#FFF3C9'],
  [140, '#E6A325'],
  [220, '#B07612'],
  [300, '#E6A325'],
  [360, '#B07612'],
];
const SEGMENTS = 90;

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function colourAt(deg: number): string {
  const i = Math.max(0, STOPS.findIndex(([d], k) => k < STOPS.length - 1 && deg >= d && deg <= STOPS[k + 1][0]));
  const [[d0, a], [d1, b]] = [STOPS[i], STOPS[i + 1]];
  const t = (deg - d0) / (d1 - d0);
  const [x, y] = [hex(a), hex(b)];
  return `rgb(${x.map((v, j) => Math.round(v + (y[j] - v) * t)).join(',')})`;
}

/** On the edge of a round button `size` across, `width` thick, inside it: put it over the button's fill. */
export function GoldRing({ size, width = 3.5 }: { size: number; width?: number }) {
  const box = size;
  const c = box / 2;
  const r = size / 2 - width / 2;
  const arcs = useMemo(
    () =>
      Array.from({ length: SEGMENTS }, (_, k) => {
        // Each a little past the next, so no seams show.
        const a0 = (k / SEGMENTS) * 2 * Math.PI - Math.PI / 2;
        const a1 = ((k + 1.15) / SEGMENTS) * 2 * Math.PI - Math.PI / 2;
        const p = (a: number) => `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
        return { d: `M ${p(a0)} A ${r} ${r} 0 0 1 ${p(a1)}`, colour: colourAt(((k + 0.5) / SEGMENTS) * 360) };
      }),
    [c, r],
  );
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width: box, height: box }}>
      <Spin duration={3200}>
        <Svg width={box} height={box}>
          {arcs.map((a, k) => (
            <Path key={k} d={a.d} stroke={a.colour} strokeWidth={width} fill="none" />
          ))}
        </Svg>
      </Spin>
    </View>
  );
}
