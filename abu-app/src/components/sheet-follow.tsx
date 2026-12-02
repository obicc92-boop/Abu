/**
 * The sheet's line and its sol-fa together, following the music (the owner, 2 December 2026, on Check line by line:
 * "when you scroll up to follow the solfa score reader the staff score… goes up… I suggest both the staff score &
 * the solfa score move across the screen depending on which part or the whole choir parts the reviewer selected"):
 * the original sheet's line over the line of sol-fa drawn in one row, each sliding across under a line that marks
 * where the music is, kept where they agree (a bar of the picture over the same bar of the sol-fa). For a part, the
 * picture is that voice's staff and the sol-fa its row; for the choir, every voice's. Dragged along, either one
 * takes the other with it.
 *
 * Where the bars and staves are in the picture comes with the library's lines (SheetLine.layout, found by
 * abu-reader/scripts/library-line-layout.ts); without it (a scan's line), the music is spread evenly across the
 * picture.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';

import { lineSheetUrl, type SheetLine } from '@/api/client';
import { songBars, type BarSpan } from '@/score/bars';
import { layoutScore, type ScoreSystem } from '@/score/layout';
import { sheetCrop, sheetPlaces, solfaPlaces } from '@/score/sheet-place';
import type { ParsedSong } from '@/solfa';
import { partColor } from '@/theme/tokens';

import { ScoreLine, useScoreLook } from './score';

/** The sol-fa row's type, as Check the reading draws a line in one row (line-rows.tsx). */
const NOTE_SIZE = 12.5;
const CHAR = NOTE_SIZE * 0.6;
/** The score line's padding and the parts' coloured edge before its first beat (score.tsx: PAD, EDGE). */
const LEAD = 6 + 4 + 5;
const PAD_X = 6;
/** Where the music is kept, as a share of the view's width (a little left of the middle, to see what's coming). */
const AHEAD = 0.32;

interface Props {
  picture: SheetLine;
  /** The line of sol-fa alone, as played. */
  song: ParsedSong;
  /** The voice picked, or null for the whole choir. */
  part: string | null;
  /** The beat playing (or paused on), or -1. */
  beat: number;
  playing: boolean;
  /** The picture larger. */
  zoom: boolean;
  /** The bars' numbers over the sol-fa: the first one's as the song numbers it, the one picked, and a tap on one. */
  firstBar: number;
  pickedBar: number | null;
  onBar(bar: number): void;
}

export function SheetFollow({ picture, song, part, beat, playing, zoom, firstBar, pickedBar, onBar }: Props) {
  const look = useScoreLook();
  const [view, setView] = useState(0);
  const sheet = useRef<ScrollViewInstance>(null);
  const solfa = useRef<ScrollViewInstance>(null);
  const bars = useMemo(() => songBars(song), [song]);

  // The picture: the voice's staff (with room for its notes above and words below), or every voice's.
  const { top, bottom, staff } = sheetCrop(picture, part);
  const shownH = part && staff ? (zoom ? 190 : 125) : zoom ? 360 : 230;
  const scale = shownH / Math.max(1, bottom - top);
  const shownW = picture.width * scale;
  // Where the music is across the picture (by its bars' edges, or spread evenly) and across the sol-fa.
  const onSheet = useMemo(() => sheetPlaces(picture, bars, song.total, staff), [picture, bars, song.total, staff]);
  // The sol-fa in one row (the voice's alone, with its words), laid out as the score does.
  const systems = useMemo(() => layoutScore(song, { oneLine: true, only: part }), [song, part]);
  const widths = useMemo(() => systems.map((s) => 2 * PAD_X + 9 + s.widths.reduce((a, w) => a + w, 0) * CHAR), [systems]);
  const onSolfa = useMemo(() => solfaPlaces(systems, widths, LEAD, CHAR), [systems, widths]);
  const sheetX = onSheet.x;
  const sheetBeat = onSheet.beat;
  const solfaX = onSolfa.x;
  const solfaBeat = onSolfa.beat;

  // Following the music: both kept with the beat playing, a little left of the middle.
  const lead = useRef<'sheet' | 'solfa' | null>(null);
  const shown = beat >= 0 ? beat : null;
  useEffect(() => {
    if (shown === null || !view) return;
    sheet.current?.scrollTo({ x: Math.max(0, sheetX(shown) * scale - view * AHEAD), animated: true });
    solfa.current?.scrollTo({ x: Math.max(0, solfaX(shown) - view * AHEAD), animated: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, view, scale, part, zoom]);
  // Dragged along by hand (not while playing): the other one comes to the same place in the music.
  const dragged = (from: 'sheet' | 'solfa', e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (playing || lead.current !== from || !view) return;
    const x = e.nativeEvent.contentOffset.x + view * AHEAD;
    if (from === 'sheet') solfa.current?.scrollTo({ x: Math.max(0, solfaX(sheetBeat(x / scale)) - view * AHEAD), animated: false });
    else sheet.current?.scrollTo({ x: Math.max(0, sheetX(solfaBeat(x)) * scale - view * AHEAD), animated: false });
  };

  const ink = part ? partColor(part) : '#D14617';
  return (
    <View onLayout={(e) => setView(Math.round(e.nativeEvent.layout.width))} style={styles.box}>
      <ScrollView
        ref={sheet}
        horizontal
        showsHorizontalScrollIndicator
        scrollEventThrottle={16}
        onScrollBeginDrag={() => (lead.current = 'sheet')}
        onScroll={(e) => dragged('sheet', e)}
        style={styles.paper}
      >
        <View style={{ width: shownW, height: shownH, overflow: 'hidden' }}>
          <Image
            source={{ uri: lineSheetUrl(picture.key) }}
            style={{ position: 'absolute', left: 0, top: -top * scale, width: shownW, height: picture.height * scale }}
            resizeMode="stretch"
            accessibilityLabel={part ? `The original sheet: the ${part} staff` : 'The original sheet'}
          />
          {shown !== null ? <View pointerEvents="none" style={[styles.playhead, { left: sheetX(shown) * scale - 1, backgroundColor: ink }]} /> : null}
        </View>
      </ScrollView>
      <ScrollView
        ref={solfa}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => (lead.current = 'solfa')}
        onScroll={(e) => dragged('solfa', e)}
      >
        <View style={{ flexDirection: 'row' }}>
          {systems.map((s: ScoreSystem, k) => (
            <View key={s.id} style={{ width: widths[k] }}>
              <ScoreLine
                system={s}
                activeBeat={beat >= 0 ? Math.floor(beat) : -1}
                palette={look}
                size={NOTE_SIZE}
                big={false}
                transpose={0}
                maxChars={0}
                charWidth={CHAR}
                picked={null}
                canEdit={false}
                onBar={() => {}}
                numbers={{ first: firstBar + barsBefore(bars, s.start), picked: pickedBar, onBar }}
              />
            </View>
          ))}
          {shown !== null ? <View pointerEvents="none" style={[styles.playhead, { left: solfaX(shown) - 1, backgroundColor: ink, opacity: 0.55 }]} /> : null}
        </View>
      </ScrollView>
    </View>
  );
}

/** How many of the line's bars come before a beat. */
function barsBefore(bars: BarSpan[], beat: number): number {
  return bars.filter((b) => b.from < beat - 1e-6).length;
}

const styles = StyleSheet.create({
  box: { gap: 6 },
  // The sheet is printed black on white, in light and dark alike.
  paper: { backgroundColor: '#ffffff', borderRadius: 10 },
  playhead: { position: 'absolute', top: 0, bottom: 0, width: 2, borderRadius: 1 },
});
