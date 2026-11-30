/**
 * Checking a song line by line against its original sheet, before it goes live (the owner, 30 November 2026:
 * "place the original sheets line by line with the transcribed software line by line so that the admin will check…
 * all of the lines… before any songs are approved… there has to be a human check"). As Check the reading shows a
 * scanned sheet: one line at a time, the sheet's line above, the line of sol-fa under it (drawn as singers will see
 * it, and played), then Looks right, or Fix this line in the song editor. Put live comes once every line is checked;
 * a line changed afterwards is checked again (abu-api/src/domain/line-checks.ts). From the admin page's Waiting list.
 * The song's verses after the first (its [Verses] block, shown under the score) are the last step, "V": the sheet's
 * lines one under another (where it prints its verses) and the verses as singers will see them, with where their
 * words came from.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';

import { api, lineSheetUrl, sheetUrl, type SheetLine } from '@/api/client';
import { useSongPlayer } from '@/audio/use-song-player';
import { CheckIcon, ZoomIcon } from '@/components/icons';
import { PlayButton } from '@/components/player-controls';
import { Score } from '@/components/score';
import { Verses } from '@/components/verses';
import { Body, Button, Card, ErrorText, Kicker, Loading, Page, TopBar } from '@/components/ui';
import { barsBefore, musicText, songPieces, type Piece } from '@/lib/song-pieces';
import { KEY_NAMES, parseKey, parseSolfa } from '@/solfa';
import { useSession } from '@/state/session';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

type Music = Extract<Piece, { kind: 'music' }>;

export default function AdminCheckScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSession();
  const styles = useStyles();
  const colors = useColors();
  const queryClient = useQueryClient();
  const song = useQuery({ queryKey: ['song', id], queryFn: () => api.song(id!), enabled: !!id });
  const sheet = useQuery({ queryKey: ['sheet-lines', id], queryFn: () => api.sheetLines(id!), enabled: !!id && !!s.admin });
  // Back from fixing a line in the editor: the song and its checks as they are now.
  useFocusEffect(
    useCallback(() => {
      void song.refetch();
      void sheet.refetch();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  const [current, setCurrent] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [width, setWidth] = useState(0);

  const solfa = song.data?.solfa ?? '';
  const pieces = useMemo(() => songPieces(solfa), [solfa]);
  const music = useMemo(() => pieces.flatMap((p, i) => (p.kind === 'music' ? [{ piece: p as Music, at: i }] : [])), [pieces]);
  const firstBars = useMemo(() => barsBefore(pieces), [pieces]);
  const lines: SheetLine[] = sheet.data?.lines ?? [];
  const count = Math.min(lines.length, music.length);
  // The verses after the first: their [Verses] block as the song's text has it, checked as a step after the lines.
  const versesBlock = useMemo(() => versesOf(solfa), [solfa]);
  const allVerses = useMemo(() => (versesBlock ? parseSolfa(solfa, { time: song.data?.time_signature ?? '4/4' }).extraVerses : []), [solfa, versesBlock, song.data?.time_signature]);
  const steps = count + (versesBlock ? 1 : 0);
  const onVerses = !!versesBlock && current >= count;
  const at = Math.min(current, Math.max(0, count - 1));
  const here = music[at];
  const pictured = lines[at];
  const text = here ? musicText(solfa, here.piece) : '';
  const isChecked = (i: number) => (i === count ? !!versesBlock && sheet.data?.verses?.text === versesBlock : !!music[i] && lines[i]?.checked?.text === musicText(solfa, music[i].piece));
  const checkedCount = Array.from({ length: steps }, (_, i) => i).filter(isChecked).length;
  const allChecked = count > 0 && checkedCount === steps && lines.length === music.length;

  // The line on its own, from the key it starts in (the song's, or the last "Doh is" before it), to draw and play.
  const key = useMemo(() => {
    let k = song.data?.doh ?? 0;
    for (const p of pieces.slice(0, here?.at ?? 0)) if (p.kind === 'key') k = parseKey(p.name)?.semitone ?? k;
    return k;
  }, [pieces, here, song.data?.doh]);
  const parsed = useMemo(() => parseSolfa(text, { time: song.data?.time_signature ?? '4/4', key }), [text, key, song.data?.time_signature]);
  const player = useSongPlayer(text ? parsed : null, key);

  const done = async () => {
    await Promise.all([sheet.refetch(), queryClient.invalidateQueries({ queryKey: ['admin-songs'] })]);
  };
  const step = onVerses ? count : at;
  const check = useMutation({
    mutationFn: () => (onVerses ? api.checkSheetLine(id!, 0, versesBlock!) : api.checkSheetLine(id!, at + 1, text)),
    onSuccess: async () => {
      await done();
      // On to the next line still to check, after this one or else before it.
      const next = [...Array(steps).keys()].find((i) => i > step && !isChecked(i)) ?? [...Array(steps).keys()].find((i) => i < step && !isChecked(i));
      if (next !== undefined) {
        player.stop();
        setCurrent(next);
      }
    },
  });
  const uncheck = useMutation({ mutationFn: () => api.uncheckSheetLine(id!, onVerses ? 0 : at + 1), onSuccess: done });
  const approve = useMutation({
    mutationFn: () => api.approveSong(id!),
    onSuccess: async () => {
      await Promise.all(['admin-songs', 'me', 'songs', 'home'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
      router.back();
    },
  });

  if (s.status === 'signedIn' && !s.loadingMe && !s.admin) return <Redirect href="/" />;
  const go = (i: number) => {
    player.stop();
    setCurrent(Math.max(0, Math.min(steps - 1, i)));
  };
  const from = firstBars[here?.at ?? 0] ?? 0;
  const barCount = here ? Math.max(0, ...here.piece.rows.filter((r) => r.part).map((r) => (r.text.match(/\|/g) ?? []).length)) : 0;
  const imgHeight = zoom ? 300 : pictured ? Math.max(60, ((width || 1) * pictured.height) / pictured.width) : 0;
  const imgWidth = zoom && pictured ? (imgHeight * pictured.width) / pictured.height : width;
  const checkedHere = isChecked(step);
  const checkedBy = onVerses ? sheet.data?.verses?.by : lines[at]?.checked?.by;
  // Where the verses' words came from, as the [Verses] block says it ("# From …").
  const source = versesBlock
    ?.split('\n')
    .filter((l) => l.trim().startsWith('#'))
    .map((l) => l.trim().replace(/^#\s*/, ''))
    .join(' ');

  return (
    <Page>
      <TopBar back title={song.data?.title ?? 'Check line by line'} subtitle={`Check line by line · ${checkedCount} of ${steps} checked`} />
      {song.isPending || sheet.isPending ? <Loading /> : null}
      {song.error ? <ErrorText message={song.error.message} /> : null}
      {sheet.error ? <ErrorText message={sheet.error.message} /> : null}
      {song.data && sheet.data && !count ? (
        <Card tone="sand">
          <Body muted>This song has no sheet to check it against line by line.</Body>
        </Card>
      ) : null}
      {song.data && sheet.data && count ? (
        <>
          <Body muted>
            Compare each line of sol-fa with the same line of the original sheet: every note, rest, hold and word. Doh is {KEY_NAMES[key] ?? '?'}.
          </Body>
          {lines.length !== music.length ? (
            <ErrorText message={`The sheet has ${lines.length} lines and the song now has ${music.length}: check the lines that pair up, and look at the rest in the song.`} />
          ) : null}

          {/* A dot for each line: ticked once checked. */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dots}>
            {Array.from({ length: steps }, (_, i) => {
              const on = i === step;
              const ok = isChecked(i);
              const verses = i === count;
              return (
                <Pressable
                  key={i}
                  onPress={() => go(i)}
                  accessibilityRole="button"
                  accessibilityLabel={`${verses ? 'The verses after the first' : `Line ${i + 1}`}${ok ? ', checked' : ''}`}
                  style={[styles.dot, ok && styles.dotDone, on && styles.dotOn]}
                >
                  {ok && !on ? <CheckIcon color={colors.ok} size={14} /> : <Text style={[styles.dotText, on && { color: colors.onPrimary }]}>{verses ? 'V' : i + 1}</Text>}
                </Pressable>
              );
            })}
          </ScrollView>

{onVerses ? (
          <>
          <Card style={styles.flush}>
            <View style={styles.pad}>
              <Kicker>The original sheet</Kicker>
              <Text style={styles.small}>Where the sheet prints its verses, they’re under its lines here.</Text>
            </View>
            <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.paper}>
              {width
                ? lines.map((l) => (
                    <Image
                      key={l.line}
                      source={{ uri: lineSheetUrl(l.key) }}
                      style={{ width, height: Math.max(40, (width * l.height) / l.width) }}
                      resizeMode="contain"
                      accessibilityLabel={`The original sheet, line ${l.line}`}
                    />
                  ))
                : null}
            </View>
            {song.data.sheet_key ? (
              <Pressable onPress={() => void Linking.openURL(sheetUrl(song.data.id))} accessibilityRole="link" style={styles.pad}>
                <Text style={[styles.link, { color: colors.link }]}>Open the whole sheet (PDF) ›</Text>
              </Pressable>
            ) : null}
          </Card>

          <Card style={{ gap: 6 }}>
            <Kicker>The verses after the first</Kicker>
            <Text style={styles.small}>As singers will see them under the score. Check every word{source ? `: ${source}` : ''}.</Text>
            <Verses verses={allVerses} ink={colors.ink} muted={colors.muted} title={null} />
          </Card>
          </>
        ) : (
          <>
          <Card style={styles.flush}>
            <View style={[styles.rowBetween, styles.pad]}>
              <Kicker>
                The original sheet · line {at + 1}
                {barCount ? ` · bars ${from + 1}–${from + barCount}` : ''}
              </Kicker>
              <Pressable onPress={() => setZoom(!zoom)} accessibilityRole="button" accessibilityLabel={zoom ? 'Show the whole line' : 'Zoom in'} hitSlop={8}>
                <ZoomIcon color={colors.muted} out={zoom} />
              </Pressable>
            </View>
            <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.paper}>
              {pictured && width ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={zoom}>
                  <Image source={{ uri: lineSheetUrl(pictured.key) }} style={{ width: imgWidth, height: imgHeight }} resizeMode="contain" accessibilityLabel={`The original sheet, line ${at + 1}`} />
                </ScrollView>
              ) : null}
            </View>
            {song.data.sheet_key ? (
              <Pressable onPress={() => void Linking.openURL(sheetUrl(song.data.id))} accessibilityRole="link" style={styles.pad}>
                <Text style={[styles.link, { color: colors.link }]}>Open the whole sheet (PDF) ›</Text>
              </Pressable>
            ) : null}
          </Card>

          <Card style={{ gap: 10 }}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Kicker>In sol-fa · line {at + 1}</Kicker>
                <Text style={styles.small}>As singers will see it.</Text>
              </View>
              <PlayButton playing={player.playing} onPress={() => player.togglePlay()} size={42} />
            </View>
            <Score song={parsed} activeBeat={player.playing ? player.beat : -1} flagProblems />
          </Card>
          </>
        )}

          {checkedHere ? (
            <View style={styles.checkedNote}>
              <CheckIcon color={colors.ok} size={16} />
              <Text style={styles.small}>Checked{checkedBy ? ` by ${checkedBy}` : ''}.</Text>
              <Pressable onPress={() => uncheck.mutate()} accessibilityRole="button" hitSlop={6}>
                <Text style={[styles.link, { color: colors.link }]}>Undo</Text>
              </Pressable>
            </View>
          ) : null}
          <View style={styles.actions}>
            {checkedHere ? (
              <Button label={step + 1 < steps ? (step + 1 === count ? 'The verses' : 'Next line') : 'First line'} kind="ghost" onPress={() => go(step + 1 < steps ? step + 1 : 0)} style={{ flex: 1 }} />
            ) : (
              <Button label="Looks right" busy={check.isPending} onPress={() => check.mutate()} style={{ flex: 1 }} />
            )}
            <Button
              label={onVerses ? 'Fix the verses' : 'Fix this line'}
              kind="ghost"
              onPress={() => router.push({ pathname: '/song-editor', params: onVerses ? { id: id! } : { id: id!, bar: String(from + 1) } })}
              style={{ flex: 1 }}
            />
          </View>
          {check.error ? <ErrorText message={check.error.message} /> : null}
          {uncheck.error ? <ErrorText message={uncheck.error.message} /> : null}

          {allChecked ? (
            <Card tone="sand" style={{ gap: 10 }}>
              <Body>Every line{versesBlock ? ' and the verses' : ''} checked.</Body>
              <Button label="Put live" busy={approve.isPending} onPress={() => approve.mutate()} />
              {approve.error ? <ErrorText message={approve.error.message} /> : null}
            </Card>
          ) : (
            <Text style={styles.small}>Put live comes once every line is checked ({steps - checkedCount} to go).</Text>
          )}
        </>
      ) : null}
    </Page>
  );
}

const useStyles = makeStyles((colors) => ({
  dots: { gap: 8, paddingVertical: 2 },
  dot: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  dotDone: { borderColor: colors.ok },
  dotOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  dotText: { fontFamily: fonts.bold, fontSize: 13, color: colors.ink },
  flush: { paddingHorizontal: 0, paddingVertical: 0, overflow: 'hidden' },
  pad: { paddingHorizontal: 14, paddingVertical: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  // The sheet is printed black on white, in light and dark alike.
  paper: { backgroundColor: '#ffffff' },
  link: { fontFamily: fonts.bold, fontSize: 13 },
  small: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 17, color: colors.muted },
  checkedNote: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actions: { flexDirection: 'row', gap: 10 },
}));

/** The song's [Verses] block as its text has it (to the next section, or the end), or null. */
function versesOf(solfa: string): string | null {
  const lines = solfa.split('\n');
  const start = lines.findIndex((l) => /^\s*\[verses\]\s*$/i.test(l));
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && /^\s*\[.+\]\s*$/.test(l));
  if (end < 0) end = lines.length;
  while (end > start + 1 && !lines[end - 1].trim()) end--;
  return lines.slice(start, end).join('\n');
}
