/**
 * For the pianist (the owner's yes to the accompaniment mock-up, 1 December 2026): the song's original sheet, line
 * by line, as the score it was transcribed from prints it, its accompaniment's staves with the voices', to play from.
 * From the accompaniment's options on the song's page (src/components/accompaniment.tsx); the Play here is the
 * song's own (the app's player), with the accompaniment as set there.
 */
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Text, View } from 'react-native';

import { api, lineSheetUrl } from '@/api/client';
import { useNowPlaying } from '@/audio/now-playing';
import { PlayButton } from '@/components/player-controls';
import { Body, Card, ErrorText, Kicker, Loading, Page, TopBar } from '@/components/ui';
import { openSheet } from '@/lib/sheets-cache';
import { KEY_NAMES, mod12, parseSolfa } from '@/solfa';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

export default function PianistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useStyles();
  const colors = useColors();
  const song = useQuery({ queryKey: ['song', id], queryFn: () => api.song(id!), enabled: !!id });
  const lines = useQuery({ queryKey: ['song-lines', id], queryFn: () => api.songLines(id!), enabled: !!id });
  const now = useNowPlaying();
  // The song in the app's player (it already is, from its page; opened here when this page is opened by its link).
  const { open: openSong } = now;
  useEffect(() => {
    const s = song.data;
    if (!s || now.song?.id === s.id) return;
    openSong({ id: s.id, title: s.title, composer: s.composer, solfa: s.solfa, key: s.doh, parsed: parseSolfa(s.solfa, { time: s.time_signature, key: s.doh }), countable: true, cover: s.cover_key });
  }, [song.data, now.song?.id, openSong]);
  const open = now.song?.id === id;
  const [width, setWidth] = useState(0);
  const key = song.data ? KEY_NAMES[mod12(song.data.doh + (open ? now.player.transpose : 0))] : '';
  return (
    <Page>
      <TopBar
        back
        title="For the pianist"
        subtitle={song.data ? `${song.data.title} · Doh is ${key} · ${song.data.time_signature}` : undefined}
        right={open ? <PlayButton playing={now.player.playing} onPress={() => now.player.togglePlay()} size={44} /> : undefined}
      />
      <Body muted>
        The song as its original score prints it, line by line, the accompaniment’s staves under the voices’. Play here plays the song with the accompaniment as set on its
        page{open && now.player.transpose ? `, moved to doh ${key}: the sheet stays in its own key` : ''}.
      </Body>
      {song.isPending || lines.isPending ? <Loading /> : null}
      {lines.error ? <ErrorText message={lines.error.message} /> : null}
      {lines.data && !lines.data.length ? (
        <Card tone="sand">
          <Body muted>This song has no sheet to show line by line.</Body>
        </Card>
      ) : null}
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ gap: 12 }}>
        {width
          ? lines.data?.map((l) => (
              <Card key={l.line} style={styles.flush}>
                <View style={styles.head}>
                  <Kicker>Line {l.line}</Kicker>
                </View>
                <View style={styles.paper}>
                  <Image
                    source={{ uri: lineSheetUrl(l.key) }}
                    style={{ width, height: Math.max(60, (width * l.height) / l.width) }}
                    resizeMode="contain"
                    accessibilityLabel={`The original sheet, line ${l.line}`}
                  />
                </View>
              </Card>
            ))
          : null}
      </View>
      {song.data?.sheet_key ? (
        <Text style={[styles.link, { color: colors.link }]} onPress={() => void openSheet(song.data.id, song.data.sheet_type).catch(() => {})}>
          Open the whole sheet (PDF) ›
        </Text>
      ) : null}
    </Page>
  );
}

const useStyles = makeStyles((colors) => ({
  flush: { paddingHorizontal: 0, paddingVertical: 0, overflow: 'hidden' },
  head: { paddingHorizontal: 14, paddingVertical: 10 },
  // The sheet is printed black on white, in light and dark alike.
  paper: { backgroundColor: '#ffffff' },
  link: { fontFamily: fonts.bold, fontSize: 14, paddingVertical: 8, color: colors.link },
}));
