/**
 * A song's original sheet whole, for Check the whole sheet (the owner, 3 December 2026: "another check by the Admin
 * whereby he can have a full view of the solfa sheet and also from there edit or do whatever that is possible"; the
 * song editor's check mode, src/app/song-editor.tsx): the sheet's lines one under another, each named with the bars
 * it holds in the sol-fa (which numbers every bar), whether it's been checked as it is now, and the whole sheet as it
 * came a tap away. Beside the sol-fa on a wide screen, in its place on a phone.
 */
import { Image, Linking, Pressable, Text, View } from 'react-native';

import { lineSheetUrl, type SheetLine } from '@/api/client';
import { openSheet } from '@/lib/sheets-cache';
import { barsBefore, songPieces, type Piece } from '@/lib/song-pieces';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { Body, Button, Card, Kicker } from './ui';

export function WholeSheet({
  songId,
  text,
  lines,
  checked,
  sheetType,
  hasSheet,
  loading,
}: {
  songId: string;
  /** The song's text as it is on the page, to name each line's bars. */
  text: string;
  lines: SheetLine[];
  /** The lines (by number) checked as they are now. */
  checked: ReadonlySet<number>;
  /** The whole sheet as it came (a PDF or photo), if one is attached, and its type. */
  hasSheet: boolean;
  sheetType: string | null;
  loading: boolean;
}) {
  const styles = useStyles();
  const colors = useColors();
  // Each line of music's bars, as the score numbers them: after those before it, to the next line's.
  const pieces = songPieces(text);
  const before = barsBefore([...pieces, { kind: 'other', line: 0, text: '' } as Piece]);
  const starts = pieces.flatMap((p, i) => (p.kind === 'music' ? [i] : []));
  const barsOf = (line: number): string | null => {
    const at = starts[line - 1];
    if (at === undefined) return null;
    const first = before[at] + 1;
    const last = before[starts[line] ?? pieces.length];
    return last > first ? `bars ${first}–${last}` : last === first ? `bar ${first}` : null;
  };
  return (
    <Card style={{ gap: 12 }}>
      <View style={styles.head}>
        <Kicker>The original sheet</Kicker>
        {hasSheet ? <Button small kind="ghost" label="Open the whole sheet" onPress={() => void openSheet(songId, sheetType).catch(() => {})} /> : null}
      </View>
      {lines.length ? (
        lines.map((l) => {
          const bars = barsOf(l.line);
          const done = checked.has(l.line);
          return (
            <View key={l.line} style={{ gap: 4 }}>
              <Text style={[styles.label, done && { color: colors.ok }]}>
                Line {l.line}
                {bars ? ` · ${bars}` : ''}
                {done ? ' · checked' : ''}
              </Text>
              {/* A tap opens the line's picture full size, to look closer. */}
              <Pressable onPress={() => void Linking.openURL(lineSheetUrl(l.key))} accessibilityRole="imagebutton" accessibilityLabel={`The original sheet, line ${l.line}${bars ? `, ${bars}` : ''}. Opens it full size.`}>
                <Image source={{ uri: lineSheetUrl(l.key) }} style={[styles.picture, { aspectRatio: l.width / Math.max(1, l.height), borderColor: colors.line }]} resizeMode="contain" />
              </Pressable>
            </View>
          );
        })
      ) : loading ? (
        <Body muted>Getting the sheet…</Body>
      ) : (
        <Body muted>{hasSheet ? 'This song’s sheet isn’t in lines: open the whole sheet to compare.' : 'No original sheet came with this song.'}</Body>
      )}
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  label: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.muted },
  picture: { width: '100%', borderWidth: 1, borderRadius: 8, backgroundColor: '#fff' },
}));
