/**
 * A song's original sheet, inside SolfaScores (the owner, 2 December 2026: "Original Score Opens Outside the Site…
 * Can it be done so it opens in the site?"): its pages one under another, as wide as the screen, larger with +
 * (the page can't be pinched: public/index.html), Back to where it was opened. "Save a copy" still gives the file.
 * On phones' own app the sheet opens in the phone's own viewer, as before (openSheet).
 */
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';

import { api, sheetUrl } from '@/api/client';
import { Body, ErrorText, Loading, Page, TopBar } from '@/components/ui';
import { openSheet } from '@/lib/sheets-cache';
import { release, sheetPages, showSheetsHere, type SheetPicture } from '@/lib/sheet-pages';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

/** How wide the pages are, as many times the screen. */
const ZOOMS = [1, 1.5, 2, 3];

export default function SheetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useStyles();
  const colors = useColors();
  const song = useQuery({ queryKey: ['song', id], queryFn: () => api.song(id!), enabled: !!id });
  const [pages, setPages] = useState<SheetPicture[]>([]);
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(0);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (!id) return;
    // Phones' own app: the phone's viewer, as before.
    if (!showSheetsHere) {
      void openSheet(id, song.data?.sheet_type).catch(() => {});
      router.back();
      return;
    }
    let stopped = false;
    const drawn: SheetPicture[] = [];
    sheetPages(
      id,
      (page, i, n) => {
        drawn[i] = page;
        setCount(n);
        setPages([...drawn]);
      },
      () => stopped,
    ).catch((e: unknown) => setError(e instanceof Error ? e.message : 'The sheet didn’t open.'));
    return () => {
      stopped = true;
      release(drawn);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const shownW = width * ZOOMS[zoom];
  const sizer = (
    <View style={styles.zoom}>
      <Pressable onPress={() => setZoom((z) => Math.max(0, z - 1))} disabled={zoom === 0} accessibilityRole="button" accessibilityLabel="Smaller" style={[styles.zoomKey, zoom === 0 && styles.off]}>
        <Text style={styles.zoomText}>−</Text>
      </Pressable>
      <Text style={styles.zoomValue}>{Math.round(ZOOMS[zoom] * 100)}%</Text>
      <Pressable onPress={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} disabled={zoom === ZOOMS.length - 1} accessibilityRole="button" accessibilityLabel="Larger" style={[styles.zoomKey, zoom === ZOOMS.length - 1 && styles.off]}>
        <Text style={styles.zoomText}>+</Text>
      </Pressable>
    </View>
  );

  return (
    <Page>
      <TopBar back title="Original sheet" subtitle={song.data?.title} right={sizer} />
      {error ? <ErrorText message={error} /> : null}
      {!error && !pages.length ? <Loading /> : null}
      <View onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
        {width && pages.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={zoom > 0} contentContainerStyle={{ width: shownW }}>
            <View style={{ gap: 10 }}>
              {pages.map((p, i) =>
                p ? (
                  <Image
                    key={i}
                    source={{ uri: p.url }}
                    style={[styles.paper, { width: shownW, height: (shownW * p.height) / p.width }]}
                    resizeMode="contain"
                    accessibilityLabel={`The original sheet, page ${i + 1}`}
                  />
                ) : null,
              )}
            </View>
          </ScrollView>
        ) : null}
      </View>
      {count !== null && pages.filter(Boolean).length < count ? <Body muted>{`Page ${pages.filter(Boolean).length + 1} of ${count} on its way…`}</Body> : null}
      {pages.length ? (
        <Pressable onPress={() => void Linking.openURL(sheetUrl(id!))} accessibilityRole="link">
          <Text style={[styles.link, { color: colors.link }]}>Save a copy ›</Text>
        </Pressable>
      ) : null}
    </Page>
  );
}

const useStyles = makeStyles((colors) => ({
  // The sheet is printed black on white, in light and dark alike.
  paper: { backgroundColor: '#ffffff', borderRadius: 4 },
  zoom: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  zoomKey: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  zoomText: { fontFamily: fonts.heavy, fontSize: 18, lineHeight: 20, color: colors.ink },
  zoomValue: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.muted, minWidth: 38, textAlign: 'center' },
  off: { opacity: 0.4 },
  link: { fontFamily: fonts.bold, fontSize: 13.5 },
}));
