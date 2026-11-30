/**
 * The verses after the first, under the score as a hymn book prints them (the owner, 30 November 2026: "the extra
 * hymn verses should go under the songs"): each verse's number, then its lines. From the song's `[Verses]` block
 * (ParsedSong.extraVerses, docs/solfa-format.md): a verse a paragraph, numbered from 2 (the first is under the
 * notes) unless it starts with its own number ("4. I fear no foe").
 */
import { StyleSheet, Text, View } from 'react-native';

import { fonts } from '@/theme/tokens';

/** Each verse's number and lines. */
export function numberedVerses(verses: string[]): { n: string; lines: string[] }[] {
  return verses.map((v, i) => {
    const own = v.match(/^\s*(\d+)[.)]?\s+/);
    const lines = (own ? v.slice(own[0].length) : v)
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    return { n: own ? own[1] : String(i + 2), lines };
  });
}

export function Verses({ verses, ink, muted, size = 15, title = 'More verses' }: { verses: string[]; ink: string; muted: string; size?: number; title?: string | null }) {
  if (!verses.length) return null;
  return (
    <View style={styles.box} accessibilityLabel={title ?? undefined}>
      {title ? <Text style={[styles.title, { color: muted, fontSize: Math.round(size * 0.78) }]}>{title.toUpperCase()}</Text> : null}
      {numberedVerses(verses).map((v) => (
        <View key={v.n + v.lines[0]} style={styles.verse}>
          <Text style={[styles.n, { color: muted, fontSize: size, lineHeight: size * 1.45, width: size * 1.6 }]}>{v.n}</Text>
          <View style={styles.lines}>
            {v.lines.map((l, k) => (
              <Text key={k} style={[styles.line, { color: ink, fontSize: size, lineHeight: size * 1.45 }]}>
                {l}
              </Text>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 14, paddingTop: 6, paddingBottom: 4 },
  title: { fontFamily: fonts.heavy, letterSpacing: 1.2 },
  verse: { flexDirection: 'row', alignItems: 'flex-start' },
  n: { fontFamily: fonts.heavy },
  lines: { flex: 1, minWidth: 0 },
  line: { fontFamily: fonts.body },
});
