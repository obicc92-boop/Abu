/**
 * Checking a song line by line against its original sheet, before it goes live (the owner, 30 November 2026:
 * "place the original sheets line by line with the transcribed software line by line so that the admin will check…
 * all of the lines… before any songs are approved… there has to be a human check"). As Check the reading shows a
 * scanned sheet: one line at a time, the sheet's line above, the line of sol-fa under it (drawn as singers will see
 * it, and played), then Looks right, or Fix this line, right here under the sheet's line (the owner, 1 December 2026:
 * "when they say fix the line, it stays on the same page and brings out all the editing features"): the line's rows
 * open to write in with the sol-fa keys, the sheet's line kept in sight over the keys, then Save. Put live comes once
 * every line is checked;
 * a line changed afterwards is checked again (abu-api/src/domain/line-checks.ts). From the admin page's Waiting list.
 * The song's verses after the first (its [Verses] block, shown under the score) are the last step, "V": the sheet's
 * lines one under another (where it prints its verses) and the verses as singers will see them, with where their
 * words came from.
 *
 * A line is checked with the sheet's line over its sol-fa, both moving across as it plays (the owner, 2 December
 * 2026: "Play by Parts… a function that plays each part here so the reviewer can listen to individual parts…
 * the loop button, pause button, play from the part… both the staff score & the solfa score move across the screen
 * depending on which part or the whole choir parts the reviewer selected"): the choir or one voice (its staff, its
 * row, played alone), Play and Pause, Stop, Loop, Tempo, and a bar's number to play from it (SheetFollow).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View, type ScrollViewInstance, type TextInputInstance } from 'react-native';

import { api, lineSheetUrl, type SheetLine } from '@/api/client';
import { useSongPlayer } from '@/audio/use-song-player';
import { CheckIcon, ZoomIcon } from '@/components/icons';
import { PlayButton, Stepper } from '@/components/player-controls';
import { SheetFollow } from '@/components/sheet-follow';
import { Score, type BarActions } from '@/components/score';
import { SolfaCheck } from '@/components/solfa-check';
import { PhoneKeyboardBar, SolfaKeypad } from '@/components/solfa-keypad';
import { SongLine, type ActiveRow } from '@/components/song-rows';
import { AccompanimentRow, AccompanimentSheet } from '@/components/accompaniment';
import { AboveFooter, UndoButton } from '@/components/undo-button';
import { Verses } from '@/components/verses';
import { Body, Button, Card, Chip, ErrorText, Kicker, Loading, Page, TopBar } from '@/components/ui';
import { placeCursor } from '@/lib/field-cursor';
import { applyKey, type Key, type Selection } from '@/lib/solfa-keys';
import { barsBefore, musicPiece, musicText, songPieces, versesBlock as versesOf, withRow, type Piece } from '@/lib/song-pieces';
import { useUndo } from '@/lib/undo';
import { tidyNotes } from '@/scan/line-text';
import { songBars } from '@/score/bars';
import { ACC_INSTRUMENTS, ACC_PART, accName, accompanimentOnly, accompanimentWithin, KEY_NAMES, parseKey, parseSolfa, partName, type Accompaniment } from '@/solfa';
import { useSession } from '@/state/session';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts, partColor } from '@/theme/tokens';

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
  // The accompaniment's options, on its step.
  const [accOpen, setAccOpen] = useState(false);
  const [width, setWidth] = useState(0);
  // Fixing the line here: the song's text as it's being changed (null while not fixing), the bar it was opened at (a
  // bar's Edit on the line), and the row being typed in with the sol-fa keys, as in the song editor.
  const [draft, setDraft] = useState<string | null>(null);
  const [fixAt, setFixAt] = useState<number | null>(null);
  const [active, setActive] = useState<ActiveRow | null>(null);
  const [keyboard, setKeyboard] = useState(false);
  const [sel, setSel] = useState<Selection>({ start: 0, end: 0 });
  const rowFields = useRef(new Map<string, TextInputInstance | null>());
  const undo = useUndo<{ draft: string; value: string | null; sel: Selection; at: string | null }>();
  // The verses being fixed: their block's text after "[Verses]".
  const [versesDraft, setVersesDraft] = useState<string | null>(null);
  // The sheet's line over the keys while typing: fitted, or bigger to scroll along.
  const [stripZoom, setStripZoom] = useState(false);
  // Listening: the choir or one voice (null: the choir), round and round or not, and the bar picked to play from.
  const [voice, setVoice] = useState<string | null>(null);
  const [looping, setLooping] = useState(false);
  const [pickedBar, setPickedBar] = useState<number | null>(null);
  const screen = useWindowDimensions();

  const solfa = song.data?.solfa ?? '';
  const pieces = useMemo(() => songPieces(solfa), [solfa]);
  const music = useMemo(() => pieces.flatMap((p, i) => (p.kind === 'music' ? [{ piece: p as Music, at: i }] : [])), [pieces]);
  const firstBars = useMemo(() => barsBefore(pieces), [pieces]);
  const lines: SheetLine[] = sheet.data?.lines ?? [];
  const count = Math.min(lines.length, music.length);
  // The verses after the first: their [Verses] block as the song's text has it, checked as a step after the lines.
  const versesBlock = useMemo(() => versesOf(solfa), [solfa]);
  const allVerses = useMemo(() => (versesBlock ? parseSolfa(solfa, { time: song.data?.time_signature ?? '4/4' }).extraVerses : []), [solfa, versesBlock, song.data?.time_signature]);
  // Its accompaniment, listened to as the last step ("P": src/solfa/accompaniment.ts).
  const accQ = useQuery({ queryKey: ['accompaniment', id], queryFn: () => api.accompaniment(id!), enabled: !!id && !!s.admin });
  const accData = accQ.data ?? null;
  // The steps: each line, then the verses after the first, then the accompaniment.
  const extra: ('verses' | 'acc')[] = [...(versesBlock ? (['verses'] as const) : []), ...(accData ? (['acc'] as const) : [])];
  const steps = count + extra.length;
  const kindOf = (i: number): 'line' | 'verses' | 'acc' => (i < count ? 'line' : (extra[i - count] ?? 'line'));
  const kind = current >= count ? kindOf(Math.min(current, steps - 1)) : 'line';
  const onVerses = kind === 'verses';
  const onAcc = kind === 'acc';
  const at = Math.min(current, Math.max(0, count - 1));
  const here = music[at];
  const pictured = lines[at];
  const text = here ? musicText(solfa, here.piece) : '';
  const isChecked = (i: number) =>
    kindOf(i) === 'verses'
      ? !!versesBlock && sheet.data?.verses?.text === versesBlock
      : kindOf(i) === 'acc'
        ? !!accData?.checked
        : !!music[i] && lines[i]?.checked?.text === musicText(solfa, music[i].piece);
  const checkedCount = Array.from({ length: steps }, (_, i) => i).filter(isChecked).length;
  // It opens on the first step still to check, once the lines and the accompaniment are known (the owner, 4 December
  // 2026: a song sent back for its accompaniment alone opened on line 1, every line ticked, its step out of sight).
  const [opened, setOpened] = useState(false);
  if (!opened && song.data && sheet.data && !accQ.isPending) {
    setOpened(true);
    const first = Array.from({ length: steps }, (_, i) => i).find((i) => !isChecked(i));
    if (first) setCurrent(first);
  }
  const allChecked = count > 0 && checkedCount === steps && lines.length === music.length;

  // The line on its own, from the key it starts in (the song's, or the last "Doh is" before it), to draw and play.
  const key = useMemo(() => {
    let k = song.data?.doh ?? 0;
    for (const p of pieces.slice(0, here?.at ?? 0)) if (p.kind === 'key') k = parseKey(p.name)?.semitone ?? k;
    return k;
  }, [pieces, here, song.data?.doh]);
  // While fixing, the line as it's being changed: drawn, checked and played.
  const draftPieces = useMemo(() => (draft === null ? null : songPieces(draft)), [draft]);
  const shownText = useMemo(() => {
    if (draft === null || !draftPieces) return text;
    const p = draftPieces[musicPiece(draftPieces, at)];
    return p?.kind === 'music' ? musicText(draft, p) : '';
  }, [draft, draftPieces, at, text]);
  const parsed = useMemo(() => parseSolfa(shownText, { time: song.data?.time_signature ?? '4/4', key }), [shownText, key, song.data?.time_signature]);
  // The song's written accompaniment for this line alone (from where the line starts in the song), so the line plays
  // as the song does, and shows it in the key to the colours; none while the line is being fixed (its beats may
  // change). Never an introduction or one SolfaScores makes: only what's checked here plays.
  const lineFrom = useMemo(() => {
    let n = 0;
    for (const p of pieces.slice(0, here?.at ?? 0)) if (p.kind === 'music') n += parseSolfa(musicText(solfa, p), { time: song.data?.time_signature ?? '4/4' }).total;
    return n;
  }, [pieces, here, solfa, song.data?.time_signature]);
  const lineAcc = useMemo((): Accompaniment | null => {
    if (!accData || draft !== null || !parsed.total) return null;
    return accompanimentWithin(accData, lineFrom, lineFrom + parsed.total);
  }, [accData, draft, parsed.total, lineFrom]);
  // "Strings, trumpets and timpani" (those playing in this line), "Organ".
  const lineAccName = lineAcc ? accName(lineAcc, lineAcc.layers) : '';
  const lineAccOnly = useMemo(() => (lineAcc ? accompanimentOnly(parsed, lineAcc) : []), [parsed, lineAcc]);
  const player = useSongPlayer(shownText ? parsed : null, key, null, undefined, lineAcc, { plain: true });
  const lineAccOn = !!lineAcc && !!player.accompaniment?.on;
  const draftProblems = useMemo(() => (draft === null ? false : parseSolfa(draft, { time: song.data?.time_signature ?? '4/4', key: song.data?.doh ?? 0 }).errors.length > 0), [draft, song.data?.time_signature, song.data?.doh]);

  const done = async () => {
    await Promise.all([sheet.refetch(), accQ.refetch(), queryClient.invalidateQueries({ queryKey: ['admin-songs'] })]);
  };
  const step = kind === 'line' ? at : Math.min(current, steps - 1);
  // The whole song with its accompaniment, for the accompaniment's step: the piano alone, or with the voices.
  const wholeSong = useMemo(() => (solfa ? parseSolfa(solfa, { time: song.data?.time_signature ?? '4/4', key: song.data?.doh ?? 0 }) : null), [solfa, song.data?.time_signature, song.data?.doh]);
  const whole = useSongPlayer(onAcc ? wholeSong : null, song.data?.doh ?? 0, null, undefined, accData);
  const listen = (alone: boolean) => {
    if (whole.playing) whole.stop();
    if (alone !== (whole.mix.solo === ACC_PART)) whole.toggleSolo(ACC_PART);
    whole.playFrom(0);
  };
  const check = useMutation({
    mutationFn: () => (onAcc ? api.checkAccompaniment(id!, true) : onVerses ? api.checkSheetLine(id!, 0, versesBlock!) : api.checkSheetLine(id!, at + 1, text)),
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
  const uncheck = useMutation({ mutationFn: () => (onAcc ? api.checkAccompaniment(id!, false) : api.uncheckSheetLine(id!, onVerses ? 0 : at + 1)), onSuccess: done });
  // "Turn it off": the song goes live without it (it can't be fixed note by note here).
  const turnOff = useMutation({
    mutationFn: () => api.removeAccompaniment(id!),
    onSuccess: async () => {
      whole.stop();
      setCurrent(0);
      await done();
    },
  });
  const approve = useMutation({
    mutationFn: () => api.approveSong(id!),
    onSuccess: async () => {
      await Promise.all(['admin-songs', 'me', 'songs', 'home'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
      router.back();
    },
  });

  // Fixing (as the song editor writes a line: src/app/song-editor.tsx).
  const fixing = draft !== null || versesDraft !== null;
  const activePart = (() => {
    if (!active || !draftPieces) return null;
    const p = draftPieces[musicPiece(draftPieces, active.line)];
    return p?.kind === 'music' ? (p.rows[active.row]?.part ?? null) : null;
  })();
  const activeField = () => (active ? (rowFields.current.get(`${active.line}:${active.row}`) ?? null) : null);
  const writingAt = () => (active ? `${active.line}:${active.row}` : null);
  /** A change to the line, kept for Undo (`typing`: a run of typing is one step). */
  const change = (next: string, typing = false) => {
    if (draft === null || next === draft) return;
    undo.keep({ draft, value: active?.value ?? null, sel, at: writingAt() }, typing);
    setDraft(next);
  };
  const stopWriting = () => {
    activeField()?.blur();
    setActive(null);
    setKeyboard(false);
  };
  const pressKey = (k: Key) => {
    if (!active || draft === null) return;
    const next = applyKey(active.value, sel, k);
    setActive({ ...active, value: next.text });
    change(withRow(draft, musicPiece(songPieces(draft), active.line), active.row, activePart ? tidyNotes(next.text) : next.text));
    setSel(next.sel);
    const f = activeField();
    if (f && !f.isFocused()) f.focus();
    requestAnimationFrame(() => placeCursor(f, next.sel));
  };
  const undoLast = () => {
    const last = undo.take();
    if (!last) return;
    setDraft(last.draft);
    if (last.at === null || last.at !== writingAt()) return stopWriting();
    setSel(last.sel);
    if (active && last.value !== null) setActive({ ...active, value: last.value });
    const f = activeField();
    if (f && !f.isFocused()) f.focus();
    requestAnimationFrame(() => placeCursor(f, last.sel));
  };
  /** The phone's keyboard in place of the sol-fa keys, or back. */
  const switchKeys = (phone: boolean) => {
    const f = activeField();
    setKeyboard(phone);
    f?.blur();
    setTimeout(() => f?.focus(), 50);
  };
  /** Fix this line here (from a bar's Edit, typing starts at that bar, as the song numbers it). */
  const startFix = (bar: number | null) => {
    player.stop();
    undo.clear();
    setFixAt(bar);
    setDraft(solfa);
  };
  const endFix = () => {
    stopWriting();
    undo.clear();
    setDraft(null);
    setVersesDraft(null);
    saveFix.reset();
  };
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const saveFix = useMutation({
    mutationFn: async (anyway: boolean) => {
      const next = versesDraft !== null && versesBlock ? solfa.replace(versesBlock, () => `[Verses]\n${versesDraft.trim()}`) : draft;
      if (next === null) throw new Error('Nothing to save.');
      return api.editSong(id!, { solfa: next, ...(anyway ? { ignore_problems: true } : {}) });
    },
    onSuccess: async (saved) => {
      await Promise.all([song.refetch(), done(), queryClient.invalidateQueries({ queryKey: ['songs'] }), queryClient.invalidateQueries({ queryKey: ['songForMe', id] })]);
      // An admin's change goes in at once; if it was sent for approval all the same, say so. The accompaniment takes
      // the correction where it doubled the voices (abu-api acc-follow.ts): said, so it's listened to with it.
      setSavedNote(saved.proposed ? 'Sent for approval: the song stays as it was until it’s put in.' : followedNote(saved.accompaniment_followed, accData ? accName(accData, accData.layers) : null));
      endFix();
    },
  });

  // The dots keep the step being checked in sight (the accompaniment's is last, past the lines).
  const dotsRef = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    dotsRef.current?.scrollTo({ x: Math.max(0, step * DOT_STEP - screen.width / 3), animated: true });
  }, [step, screen.width]);
  if (s.status === 'signedIn' && !s.loadingMe && !s.admin) return <Redirect href="/" />;
  const go = (i: number) => {
    if (fixing) return;
    setSavedNote(null);
    player.stop();
    setCurrent(Math.max(0, Math.min(steps - 1, i)));
  };
  const from = firstBars[here?.at ?? 0] ?? 0;
  const barCount = here ? Math.max(0, ...here.piece.rows.filter((r) => r.part).map((r) => (r.text.match(/\|/g) ?? []).length)) : 0;
  const imgHeight = zoom ? 300 : pictured ? Math.max(60, ((width || 1) * pictured.height) / pictured.width) : 0;
  const imgWidth = zoom && pictured ? (imgHeight * pictured.width) / pictured.height : width;
  const checkedHere = isChecked(step);
  const checkedBy = onAcc ? null : onVerses ? sheet.data?.verses?.by : lines[at]?.checked?.by;
  const nextLabel = (i: number) => (kindOf(i) === 'verses' ? 'The verses' : kindOf(i) === 'acc' ? 'The accompaniment' : 'Next line');
  // Where the verses' words came from, as the [Verses] block says it ("# From …").
  const source = versesBlock
    ?.split('\n')
    .filter((l) => l.trim().startsWith('#'))
    .map((l) => l.trim().replace(/^#\s*/, ''))
    .join(' ');

  // A bar of the line tapped: play from it, play it, loop it, or Edit it here (twice quickly: Edit).
  const lineBarActions: BarActions = {
    canPlay: true,
    playFrom: (beat) => player.playFrom(beat),
    playBar: (a, b, loop) => player.playRange(a, b, { loop }),
    edit: (bar) => startFix(from + bar),
  };
  // Listening to the line: the choir, or one voice alone (its staff and row shown); Play and Pause, Stop, Loop.
  const heard = voice && parsed.parts.includes(voice) ? voice : null;
  const pickVoice = (v: string | null) => {
    setVoice(v);
    const solo = player.mix.solo;
    if (v === null ? solo !== null : solo !== v) player.toggleSolo(v ?? solo!);
  };
  const lineBars = songBars(parsed);
  const playStretch = (bar: number | null) => {
    const span = bar !== null ? lineBars[bar - from - 1] : null;
    if (looping) player.playRange(span?.from ?? 0, span?.to ?? parsed.total, { loop: true });
    else player.playFrom(span?.from ?? 0);
  };
  const playOrPause = () => {
    if (player.playing) player.pause();
    else if (player.pausedAt !== null) player.togglePlay();
    else playStretch(pickedBar);
  };
  const stopAll = () => {
    player.stop();
    setPickedBar(null);
  };
  // While typing: the sheet's line over the keys, so it stays in sight whatever the page shows.
  const stripH = pictured ? (stripZoom ? 240 : Math.min(150, (screen.width * pictured.height) / pictured.width)) : 0;
  const stripW = pictured ? (stripH * pictured.width) / pictured.height : 0;
  const strip = pictured ? (
    <View style={styles.strip}>
      <ScrollView horizontal showsHorizontalScrollIndicator={stripZoom} contentContainerStyle={{ minWidth: '100%', justifyContent: 'center' }}>
        <Image source={{ uri: lineSheetUrl(pictured.key) }} style={{ width: stripW, height: stripH }} resizeMode="contain" accessibilityLabel={`The original sheet, line ${at + 1}`} />
      </ScrollView>
      <Pressable onPress={() => setStripZoom(!stripZoom)} accessibilityRole="button" accessibilityLabel={stripZoom ? 'Show the whole line' : 'Zoom in'} hitSlop={8} style={styles.stripZoom}>
        <ZoomIcon color="#555" out={stripZoom} />
      </Pressable>
    </View>
  ) : null;
  const typing = draft !== null && !!active;
  const footer = typing ? (
    <>
      {strip}
      {keyboard ? (
        <PhoneKeyboardBar onSolfaKeys={() => switchKeys(false)} onDone={stopWriting} />
      ) : activePart ? (
        <SolfaKeypad onKey={pressKey} onUndo={undoLast} canUndo={undo.canUndo} onKeyboard={() => switchKeys(true)} onDone={stopWriting} />
      ) : null}
    </>
  ) : draft !== null && undo.canUndo ? (
    <AboveFooter>
      <UndoButton onUndo={undoLast} />
    </AboveFooter>
  ) : undefined;

  return (
    <Page footer={footer}>
      <TopBar back title={song.data?.title ?? 'Check line by line'} subtitle={`Check line by line · ${checkedCount} of ${steps} checked`} />
      {/* A note for the admin on a song waiting (what was corrected, the lines to check again). */}
      {song.data?.review === 'pending' && song.data.review_note ? (
        <Card tone="sand">
          <Body>{song.data.review_note}</Body>
        </Card>
      ) : null}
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
          <ScrollView ref={dotsRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dots}>
            {Array.from({ length: steps }, (_, i) => {
              const on = i === step;
              const ok = isChecked(i);
              const verses = kindOf(i) === 'verses';
              const accStep = kindOf(i) === 'acc';
              return (
                <Pressable
                  key={i}
                  onPress={() => go(i)}
                  disabled={fixing}
                  accessibilityRole="button"
                  accessibilityLabel={`${verses ? 'The verses after the first' : accStep ? 'The accompaniment' : `Line ${i + 1}`}${ok ? ', checked' : ''}`}
                  style={[styles.dot, ok && styles.dotDone, on && styles.dotOn, fixing && !on && { opacity: 0.4 }]}
                >
                  {ok && !on ? <CheckIcon color={colors.ok} size={14} /> : <Text style={[styles.dotText, on && { color: colors.onPrimary }]}>{verses ? 'V' : accStep ? 'P' : i + 1}</Text>}
                </Pressable>
              );
            })}
          </ScrollView>

{onAcc && accData ? (
          <>
          <Card style={styles.flush}>
            <View style={[styles.pad, { gap: 10 }]}>
              <Kicker>The accompaniment · {accName(accData, accData.layers)}</Kicker>
              <Text style={styles.small}>
                {accData.source === 'score'
                  ? 'Taken note for note from the score. Listen to it with the voices, against its staves on the sheet.'
                  : 'Made by SolfaScores from the song’s parts. Listen to it with the voices.'}
              </Text>
              {/* Its row and options, as on the song's page (the owner, 4 December 2026: "the accompaniment doesn't
                  even play or show any settings"): the instrument, how loud; the written one only, no style. */}
              {whole.accompaniment ? (
                <>
                  <AccompanimentRow acc={{ ...whole.accompaniment, own: null }} onToggle={whole.setAccOn} onOptions={() => setAccOpen(true)} />
                  <AccompanimentSheet
                    open={accOpen}
                    onClose={() => setAccOpen(false)}
                    acc={{ ...whole.accompaniment, own: null }}
                    onInstrument={whole.setAccInstrument}
                    onStyle={whole.setAccStyle}
                    onOptions={whole.setAccOptions}
                    onLevel={whole.setAccLevel}
                    onLayer={whole.setAccLayer}
                    alone={whole.mix.solo === ACC_PART}
                    onAlone={() => whole.toggleSolo(ACC_PART)}
                  />
                </>
              ) : null}
              <View style={styles.actions}>
                <Button label={whole.playing && whole.mix.solo === ACC_PART ? 'Stop' : accData.layers?.length ? 'Instruments alone' : `${ACC_INSTRUMENTS.find((x) => x.name === whole.accompaniment?.instrument)?.label ?? accData.label} alone`} kind="ghost" onPress={() => (whole.playing && whole.mix.solo === ACC_PART ? whole.stop() : listen(true))} style={{ flex: 1 }} />
                <Button label={whole.playing && whole.mix.solo !== ACC_PART ? 'Stop' : 'With the voices'} onPress={() => (whole.playing && whole.mix.solo !== ACC_PART ? whole.stop() : listen(false))} style={{ flex: 1 }} />
              </View>
              {whole.playing ? <Text style={styles.small}>Playing from the start{whole.beat >= 0 ? `, bar ${(wholeSong?.events[wholeSong.parts[0]]?.find((e) => e.start + e.dur > whole.beat)?.bar ?? 1)}` : ''}.</Text> : null}
            </View>
            {/* The sheet in a box of its own, so Sounds right stays near. */}
            <ScrollView style={{ maxHeight: Math.round(screen.height * 0.5) }} nestedScrollEnabled>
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
            </ScrollView>
          </Card>
          </>
        ) : onVerses ? (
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
              <Pressable onPress={() => router.push({ pathname: '/sheet', params: { id: song.data.id } })} accessibilityRole="link" style={styles.pad}>
                <Text style={[styles.link, { color: colors.link }]}>Open the whole sheet (PDF) ›</Text>
              </Pressable>
            ) : null}
          </Card>

          {versesDraft !== null ? (
            <Card style={{ gap: 10 }}>
              <Kicker>Fixing the verses</Kicker>
              <Text style={styles.small}>A verse a paragraph, with an empty line between verses. A line starting with # is for admins only.</Text>
              <TextInput
                value={versesDraft}
                onChangeText={setVersesDraft}
                multiline
                autoFocus
                style={[styles.versesBox, { color: colors.ink, borderColor: colors.line }]}
                accessibilityLabel="The verses after the first"
              />
              <View style={styles.actions}>
                <Button label="Save the verses" busy={saveFix.isPending} disabled={`[Verses]\n${versesDraft.trim()}` === versesBlock} onPress={() => saveFix.mutate(false)} style={{ flex: 1 }} />
                <Button label="Cancel" kind="ghost" onPress={endFix} style={{ flex: 1 }} />
              </View>
              {saveFix.error ? <ErrorText message={saveFix.error.message} /> : null}
            </Card>
          ) : (
            <Card style={{ gap: 6 }}>
              <Kicker>The verses after the first</Kicker>
              <Text style={styles.small}>As singers will see them under the score. Check every word{source ? `: ${source}` : ''}.</Text>
              <Verses verses={allVerses} ink={colors.ink} muted={colors.muted} title={null} />
            </Card>
          )}
          </>
        ) : draft === null ? (
          <Card style={{ gap: 10 }}>
            <View style={styles.rowBetween}>
              <Kicker>
                Line {at + 1}
                {barCount ? ` · bars ${from + 1}–${from + barCount}` : ''}
              </Kicker>
              <Pressable onPress={() => setZoom(!zoom)} accessibilityRole="button" accessibilityLabel={zoom ? 'The sheet smaller' : 'The sheet larger'} hitSlop={8}>
                <ZoomIcon color={colors.muted} out={zoom} />
              </Pressable>
            </View>
            <Text style={styles.small}>The original sheet over the sol-fa: they move across together as it plays. Pick a voice to hear it alone; tap a bar’s number to play from it.</Text>
            {/* The choir, or one voice: played alone, its staff and its row shown. */}
            <View style={styles.voices}>
              <Chip label="Choir" on={heard === null} onPress={() => pickVoice(null)} />
              {parsed.parts.map((p) => (
                <Chip key={p} label={partName(p)} dot={partColor(p)} on={heard === p} onPress={() => pickVoice(p)} />
              ))}
            </View>
            {pictured ? (
              <SheetFollow
                picture={pictured}
                song={parsed}
                part={heard}
                beat={player.playing ? player.beat : (player.pausedAt ?? -1)}
                playing={player.playing}
                zoom={zoom}
                firstBar={from + 1}
                pickedBar={pickedBar}
                onBar={(bar) => {
                  setPickedBar(bar);
                  playStretch(bar);
                }}
              />
            ) : null}
            <View style={styles.transport}>
              <PlayButton playing={player.playing} onPress={playOrPause} size={46} />
              <Pressable onPress={stopAll} accessibilityRole="button" style={[styles.pill, !(player.playing || player.pausedAt !== null) && { opacity: 0.45 }]}>
                <Text style={styles.pillText}>Stop</Text>
              </Pressable>
              <Pressable
                onPress={() => setLooping(!looping)}
                accessibilityRole="switch"
                accessibilityState={{ checked: looping }}
                style={[styles.pill, looping && { backgroundColor: colors.ink, borderColor: colors.ink }]}
              >
                <Text style={[styles.pillText, looping && { color: colors.onInk }]}>{pickedBar ? `Loop bar ${pickedBar}` : 'Loop'}</Text>
              </Pressable>
              <View style={{ marginLeft: 'auto' }}>
                <Stepper label="Tempo" value={player.tempo} onStep={player.changeTempo} lessLabel="Slower" moreLabel="Faster" />
              </View>
            </View>
            {player.playing || player.pausedAt !== null ? (
              <Text style={styles.small}>
                {player.playing ? 'Playing' : 'Paused'}
                {heard ? ` · ${partName(heard)} alone` : ' · the choir'}
                {pickedBar ? (looping ? ` · bar ${pickedBar} round and round` : ` · from bar ${pickedBar}`) : looping ? ' · round and round' : ''}
              </Text>
            ) : null}
            {lineAcc ? (
              <Pressable onPress={() => player.setAccOn(!lineAccOn)} accessibilityRole="switch" accessibilityState={{ checked: lineAccOn }} hitSlop={6}>
                <Text style={styles.small}>
                  {lineAccOn ? `Plays with the ${lineAccName.toLowerCase()}${heard ? ' (not while a voice plays alone)' : ''}. ` : `Plays without the ${lineAccName.toLowerCase()}. `}
                  <Text style={[styles.link, { color: colors.link }]}>{lineAccOn ? 'Turn it off' : 'Turn it on'}</Text>
                </Text>
              </Pressable>
            ) : null}
            {song.data.sheet_key ? (
              <Pressable onPress={() => router.push({ pathname: '/sheet', params: { id: song.data.id } })} accessibilityRole="link">
                <Text style={[styles.link, { color: colors.link }]}>Open the whole sheet (PDF) ›</Text>
              </Pressable>
            ) : null}
          </Card>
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
              <Pressable onPress={() => router.push({ pathname: '/sheet', params: { id: song.data.id } })} accessibilityRole="link" style={styles.pad}>
                <Text style={[styles.link, { color: colors.link }]}>Open the whole sheet (PDF) ›</Text>
              </Pressable>
            ) : null}
          </Card>

          <Card style={{ gap: 10 }}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Kicker>{draft !== null ? `Fixing line ${at + 1}` : `In sol-fa · line ${at + 1}`}</Kicker>
                <Text style={styles.small}>
                  {draft !== null ? 'Tap a note or a word to change it, against the sheet’s line above. Play plays it as it is now.' : 'As singers will see it. Tap a bar to play it or fix it.'}
                </Text>
              </View>
              <PlayButton playing={player.playing} onPress={() => player.togglePlay()} size={42} />
            </View>
            {draft !== null ? (
              <>
                <SongLine
                  key={`fix-${at}`}
                  text={draft}
                  time={song.data.time_signature}
                  doh={key}
                  line={at}
                  active={active}
                  keyboard={keyboard}
                  focusFirst={fixAt === null}
                  startBar={fixAt}
                  removable={false}
                  others={false}
                  onActive={(row) => {
                    if (row && (!active || active.line !== row.line || active.row !== row.row)) setKeyboard(false);
                    setActive(row);
                  }}
                  onLeave={(line, row) => setActive((a) => (a && a.line === line && a.row === row ? null : a))}
                  onChange={(next) => change(next, true)}
                  onSelection={setSel}
                  onField={(line, row, f) => {
                    rowFields.current.set(`${line}:${row}`, f);
                  }}
                />
                <SolfaCheck parsed={parsed} empty={!shownText.trim()} />
                <View style={styles.actions}>
                  <Button
                    label={draftProblems ? 'Save anyway' : 'Save this line'}
                    busy={saveFix.isPending}
                    disabled={draft === solfa}
                    onPress={() => {
                      stopWriting();
                      saveFix.mutate(draftProblems);
                    }}
                    style={{ flex: 1 }}
                  />
                  <Button label="Cancel" kind="ghost" onPress={endFix} style={{ flex: 1 }} />
                </View>
                {draftProblems ? <Text style={styles.small}>Some bars don’t add up yet: fix them, or save anyway.</Text> : null}
                {saveFix.error ? <ErrorText message={saveFix.error.message} /> : null}
              </>
            ) : (
              <>
                <Score
                  song={parsed}
                  activeBeat={player.playing ? player.beat : -1}
                  flagProblems
                  firstBar={from + 1}
                  barActions={lineBarActions}
                  accompaniment={lineAccOn && lineAcc ? { label: lineAccName, only: lineAccOnly } : null}
                  tempo={player.tempo}
                />
                {lineAcc ? (
                  <Pressable onPress={() => player.setAccOn(!lineAccOn)} accessibilityRole="switch" accessibilityState={{ checked: lineAccOn }} hitSlop={6}>
                    <Text style={styles.small}>
                      {lineAccOn ? `Plays with the ${lineAccName.toLowerCase()}. ` : `Plays without the ${lineAccName.toLowerCase()}. `}
                      <Text style={[styles.link, { color: colors.link }]}>{lineAccOn ? 'Turn it off' : 'Turn it on'}</Text>
                    </Text>
                  </Pressable>
                ) : null}
              </>
            )}
          </Card>
          </>
        )}

          {savedNote ? <Text style={styles.small}>{savedNote}</Text> : null}
          {fixing ? null : checkedHere ? (
            <View style={styles.checkedNote}>
              <CheckIcon color={colors.ok} size={16} />
              <Text style={styles.small}>Checked{checkedBy ? ` by ${checkedBy}` : ''}.</Text>
              <Pressable onPress={() => uncheck.mutate()} accessibilityRole="button" hitSlop={6}>
                <Text style={[styles.link, { color: colors.link }]}>Undo</Text>
              </Pressable>
            </View>
          ) : null}
          {fixing ? null : (
          <View style={styles.actions}>
            {checkedHere ? (
              <Button label={step + 1 < steps ? nextLabel(step + 1) : 'First line'} kind="ghost" onPress={() => go(step + 1 < steps ? step + 1 : 0)} style={{ flex: 1 }} />
            ) : (
              <Button label={onAcc ? 'Sounds right' : 'Looks right'} busy={check.isPending} onPress={() => check.mutate()} style={{ flex: 1 }} />
            )}
            {onAcc ? (
              <Button label="Turn it off" kind="ghost" busy={turnOff.isPending} onPress={() => turnOff.mutate()} style={{ flex: 1 }} />
            ) : (
              <Button
                label={onVerses ? 'Fix the verses' : 'Fix this line'}
                kind="ghost"
                onPress={() => (onVerses ? setVersesDraft((versesBlock ?? '').split('\n').slice(1).join('\n')) : startFix(null))}
                style={{ flex: 1 }}
              />
            )}
          </View>
          )}
          {check.error ? <ErrorText message={check.error.message} /> : null}
          {uncheck.error ? <ErrorText message={uncheck.error.message} /> : null}
          {turnOff.error ? <ErrorText message={turnOff.error.message} /> : null}

          {allChecked ? (
            <Card tone="sand" style={{ gap: 10 }}>
              <Body>{`${['Every line', versesBlock ? 'the verses' : null, accData ? 'the accompaniment' : null].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1')} checked.`}</Body>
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

/**
 * What the accompaniment did with a correction saved here: "The organ took your correction too: 2 of its notes
 * changed", and where it played along but not note for note, that it was left as written; null when it did nothing.
 */
function followedNote(f: { changed: number; left: number } | undefined, name: string | null): string | null {
  if (!f || !name) return null;
  const the = `The ${name.toLowerCase()}`;
  const took = f.changed ? `${the} took your correction too: ${f.changed === 1 ? '1 of its notes' : `${f.changed} of its notes`} changed.` : '';
  const left = f.left ? `${f.changed ? 'Where it' : `${the}`} plays along but not note for note, it’s left as written: listen to it in the last step.` : '';
  return [took, left].filter(Boolean).join(' ') || null;
}

/** A step's dot and the gap after it. */
const DOT_STEP = 42;

const useStyles = makeStyles((colors) => ({
  dots: { gap: DOT_STEP - 34, paddingVertical: 2 },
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
  voices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  transport: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  pill: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center', backgroundColor: colors.card },
  pillText: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.ink },
  // The sheet's line over the keys while typing (black on white, as printed).
  strip: { backgroundColor: '#ffffff', borderTopWidth: 1, borderTopColor: colors.line },
  stripZoom: { position: 'absolute', top: 6, right: 8, width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' },
  versesBox: { minHeight: 320, borderWidth: 1.5, borderRadius: 12, padding: 12, fontFamily: fonts.body, fontSize: 15, lineHeight: 22, textAlignVertical: 'top' },
}));
