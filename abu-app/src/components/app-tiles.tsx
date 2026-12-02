/**
 * Icons as app tiles (the owner's choice "A", 30 November 2026, after "they look so cheap"): each on its own bright
 * gradient tile with a soft shine and a white two-tone drawing, the way icons look on a phone's home screen. In the
 * Create sheet and the Add a song sheet. Drawn on a 24 grid; the tile fills its box (SheetRow's icon box).
 */
import type { ReactNode } from 'react';
import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { fonts } from '@/theme/tokens';

export type TileKind = 'write' | 'scan' | 'many' | 'paste' | 'library' | 'sing' | 'message' | 'plan' | 'notice' | 'setlist' | 'signin';

/** Each tile's gradient, top left to bottom right: gold, the tenors' teal, the basses' blue, graphite, pink, the main colours, the sopranos' red. */
const GRADIENTS: Record<TileKind, [string, string]> = {
  write: ['#F7C14B', '#E0791C'],
  scan: ['#36C2A6', '#137062'],
  many: ['#4FB8E8', '#1E5FA6'],
  paste: ['#7C8AF0', '#3343A6'],
  library: ['#5C5C68', '#22222A'],
  sing: ['#F2668F', '#B8235C'],
  message: ['#F07A3A', '#DA2F6E'],
  plan: ['#5D72E8', '#2C3A8F'],
  notice: ['#EE6A4A', '#B42A14'],
  setlist: ['#F7C14B', '#E0791C'],
  signin: ['#F07A3A', '#DA2F6E'],
};

const W = '#FFFFFF';
/** The drawings' filled shapes: white, see-through, so the tile's colour shows. */
const SOLID = 'rgba(255,255,255,0.22)';

const GLYPHS: Record<TileKind, ReactNode> = {
  write: (
    <>
      <Path d="M4 20l1.2-4.6L15.6 5a2.1 2.1 0 013 0l.4.4a2.1 2.1 0 010 3L8.6 18.8z" fill={SOLID} stroke={W} strokeWidth={1.8} strokeLinejoin="round" />
      <Path d="M13.8 6.8l3.4 3.4" stroke={W} strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M4 20l1.2-4.6 3.4 3.4z" fill={W} />
      <Path d="M14 20h6" stroke={W} strokeWidth={1.8} strokeLinecap="round" />
    </>
  ),
  scan: (
    <>
      <Path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2" fill="none" stroke={W} strokeWidth={1.9} strokeLinecap="round" />
      <Rect x={7.5} y={7} width={9} height={10} rx={1.5} fill={SOLID} />
      <Path d="M9.5 10h5M9.5 13.8h3" stroke={W} strokeWidth={1.5} strokeLinecap="round" />
      <Path d="M5 12h14" stroke={W} strokeWidth={1.9} strokeLinecap="round" />
    </>
  ),
  many: (
    <>
      <Rect x={9.5} y={3} width={11} height={13.5} rx={2} fill={SOLID} stroke={W} strokeWidth={1.6} />
      <Rect x={6.5} y={5.5} width={11} height={13.5} rx={2} fill={SOLID} stroke={W} strokeWidth={1.6} />
      <Rect x={3.5} y={8} width={11} height={13.5} rx={2} fill="rgba(255,255,255,0.32)" stroke={W} strokeWidth={1.8} />
      <Path d="M6.3 12.5h5.4M6.3 15.5h5.4M6.3 18.5h3" stroke={W} strokeWidth={1.5} strokeLinecap="round" />
    </>
  ),
  paste: (
    <>
      <Rect x={5} y={5} width={14} height={16} rx={2.5} fill={SOLID} stroke={W} strokeWidth={1.8} />
      <Rect x={8.5} y={3} width={7} height={4} rx={1.4} fill={W} />
      <SvgText x={12} y={16.2} textAnchor="middle" fontFamily={fonts.monoBold} fontSize={6.4} fill={W}>
        d:r
      </SvgText>
    </>
  ),
  library: (
    <>
      <Rect x={3.5} y={5} width={3.6} height={14} rx={1} fill={SOLID} stroke={W} strokeWidth={1.5} />
      <Rect x={8.2} y={5} width={3.6} height={14} rx={1} fill={SOLID} stroke={W} strokeWidth={1.5} />
      <Circle cx={16.3} cy={12.3} r={3.6} fill={SOLID} stroke={W} strokeWidth={1.9} />
      <Path d="M18.9 14.9l2.3 2.3" stroke={W} strokeWidth={2.1} strokeLinecap="round" />
    </>
  ),
  sing: (
    <>
      <Rect x={8} y={3} width={6} height={11} rx={3} fill={SOLID} stroke={W} strokeWidth={1.8} />
      <Path d="M5.5 11a5.5 5.5 0 0011 0M11 16.5V20M8 20h6" fill="none" stroke={W} strokeWidth={1.8} strokeLinecap="round" />
      <Circle cx={18.6} cy={17.6} r={1.6} fill={W} />
      <Path d="M20.2 17.6V12.5l1.6.6" stroke={W} strokeWidth={1.4} strokeLinecap="round" fill="none" />
    </>
  ),
  message: (
    <>
      <Path
        d="M4 6.5A2.5 2.5 0 016.5 4h11A2.5 2.5 0 0120 6.5v8a2.5 2.5 0 01-2.5 2.5H10l-4.5 3.5V17A2.5 2.5 0 014 14.5z"
        fill={SOLID}
        stroke={W}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Circle cx={8.5} cy={10.6} r={1.2} fill={W} />
      <Circle cx={12} cy={10.6} r={1.2} fill={W} />
      <Circle cx={15.5} cy={10.6} r={1.2} fill={W} />
    </>
  ),
  plan: (
    <>
      <Rect x={4} y={5.5} width={16} height={14.5} rx={2.5} fill={SOLID} stroke={W} strokeWidth={1.8} />
      <Path d="M4 10h16" stroke={W} strokeWidth={1.8} />
      <Path d="M8.5 3.5v4M15.5 3.5v4" stroke={W} strokeWidth={1.9} strokeLinecap="round" />
      <Path d="M9 15l2 2 4-4.2" fill="none" stroke={W} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  notice: (
    <>
      <Path d="M4 10.2v3.6a1.4 1.4 0 001.4 1.4H7l9 4.3V4.5L7 8.8H5.4A1.4 1.4 0 004 10.2z" fill={SOLID} stroke={W} strokeWidth={1.8} strokeLinejoin="round" />
      <Path d="M7.5 15.2l1.3 4.3" stroke={W} strokeWidth={1.8} strokeLinecap="round" />
      <Path d="M19 9.5a3.5 3.5 0 010 5" fill="none" stroke={W} strokeWidth={1.8} strokeLinecap="round" />
    </>
  ),
  setlist: (
    <>
      <Rect x={4} y={4} width={16} height={16} rx={2.5} fill={SOLID} stroke={W} strokeWidth={1.8} />
      <Path d="M7.5 9h5M7.5 12.5h5M7.5 16h3" stroke={W} strokeWidth={1.7} strokeLinecap="round" />
      <Circle cx={15.4} cy={15.6} r={1.7} fill={W} />
      <Path d="M17.1 15.6V9.2l1.6.6" stroke={W} strokeWidth={1.5} strokeLinecap="round" fill="none" />
    </>
  ),
  signin: (
    <>
      <Circle cx={12} cy={8.5} r={3.6} fill={SOLID} stroke={W} strokeWidth={1.8} />
      <Path d="M5 20c.8-3.7 3.6-5.8 7-5.8s6.2 2.1 7 5.8" fill={SOLID} stroke={W} strokeWidth={1.8} strokeLinecap="round" />
    </>
  ),
};

/** The tile filling its box: the gradient, a shine over the top half, the drawing in the middle. */
export function AppTile({ kind, radius = 16 }: { kind: TileKind; radius?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [from, to] = GRADIENTS[kind];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, boxShadow: `0 8px 18px -8px ${to}` }]}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }]}>
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
          <Defs>
            <LinearGradient id={`t${id}`} x1="0" y1="0" x2="0.6" y2="1">
              <Stop offset="0" stopColor={from} />
              <Stop offset="1" stopColor={to} />
            </LinearGradient>
            <LinearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={W} stopOpacity={0.3} />
              <Stop offset="1" stopColor={W} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width={100} height={100} fill={`url(#t${id})`} />
          <Rect width={100} height={50} fill={`url(#s${id})`} />
        </Svg>
        {/* In a view of its own, so it sits over the gradient (on the web an svg alone is drawn under it). */}
        <View>
          <Svg width={27} height={27} viewBox="0 0 24 24">
            {GLYPHS[kind]}
          </Svg>
        </View>
      </View>
    </View>
  );
}
