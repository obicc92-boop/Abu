/**
 * The accompaniment on a song's page (the owner's yes to the mock-up, 1 December 2026; src/solfa/accompaniment.ts):
 * a row under the parts, on or off, with the instrument it plays on, and its options in a sheet: the instrument,
 * how loud, the accompaniment on its own (to sing a part over it), and For the pianist (the sheet, line by line).
 * A song with its own can play one SolfaScores makes instead (Style: The song’s own, Gentle or Praise).
 * An accompaniment with layers (the Hallelujah's trumpets and timpani over its strings) has each on or off there too.
 */
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { ACC_INSTRUMENTS, ACC_STYLES, accName, type AccInstrument, type AccStyle } from '@/solfa';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { BottomSheet } from './bottom-sheet';
import { Button } from './ui';

export interface AccState {
  source: 'score' | 'made';
  label: string;
  on: boolean;
  level: number;
  instrument: AccInstrument;
  style: AccStyle;
  /** A hymn's own organ, played or not: a made one, Gentle or Praise, can play instead. Null for one written in the score. */
  own?: { label: string; instrument: AccInstrument } | null;
  intro: 'none' | 'last' | 'first';
  introBars: number;
  interlude: number;
  allVerses: boolean;
  chords: boolean;
  /** The song's verses: its first and those after it. */
  verses: number;
  /** Its layers (Trumpets, Timpani), each on or off. */
  layers?: { label: string; on: boolean }[];
  /** The bars of the introduction written in its score, when it opens with one (none is added before it); else 0. */
  ownIntroBars?: number;
  /** Written in the score: it plays as written, beginning as the score does, so no introduction is added. */
  asWritten?: boolean;
}

/** "Strings, trumpets and timpani": the accompaniment and the layers turned on. */
const playingName = (acc: Pick<AccState, 'label' | 'layers'>) => accName(acc, (acc.layers ?? []).filter((l) => l.on));

export type AccOptions = Partial<Pick<AccState, 'intro' | 'introBars' | 'interlude' | 'allVerses' | 'chords'>>;

/** Loudness choices: softer, as made, louder (`level` in the player). */
const LEVELS = [
  { label: 'Soft', level: 0.6 },
  { label: 'Medium', level: 1 },
  { label: 'Full', level: 1.4 },
];

const instrumentName = (i: AccInstrument) => ACC_INSTRUMENTS.find((x) => x.name === i)?.label ?? 'Piano';

export function KeysIcon({ size = 26, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={(size * 20) / 26} viewBox="0 0 26 20" fill="none" aria-hidden>
      <Rect x={1} y={1} width={24} height={18} rx={2} stroke={color} strokeWidth={1.6} />
      <Path d="M7 1v11M13 1v11M19 1v11" stroke={color} strokeWidth={1.6} />
      <Path d="M5 1h4v7H5zM11 1h4v7h-4zM17 1h4v7h-4z" fill={color} />
    </Svg>
  );
}

/** The row under the parts: on or off, and the instrument (its options open from it). */
export function AccompanimentRow({ acc, onToggle, onOptions }: { acc: AccState; onToggle(on: boolean): void; onOptions(): void }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={[styles.row, !acc.on && styles.rowOff]}>
      <KeysIcon color={colors.ink} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.title}>Accompaniment</Text>
        <Text style={styles.small} numberOfLines={1}>
          {acc.source === 'score' ? `${playingName(acc)} · from the score` : `Made by SolfaScores · ${ACC_STYLES.find((x) => x.name === acc.style)?.label ?? 'Hymn'}`}
        </Text>
      </View>
      <Pressable onPress={onOptions} accessibilityRole="button" accessibilityLabel={`Accompaniment options: ${instrumentName(acc.instrument)}`} style={styles.pill}>
        <Text style={styles.pillText}>{instrumentName(acc.instrument)} ▾</Text>
      </Pressable>
      <Switch value={acc.on} onValueChange={onToggle} accessibilityLabel="Play the accompaniment" trackColor={{ true: colors.primary, false: colors.line }} />
    </View>
  );
}

/** The accompaniment's options. `alone`: the accompaniment playing with no voices (the mix's solo). */
export function AccompanimentSheet(props: {
  open: boolean;
  onClose(): void;
  acc: AccState;
  onInstrument(i: AccInstrument): void;
  /** A style chosen; `own`: the song's own accompaniment again. */
  onStyle(s: AccStyle | 'own'): void;
  onOptions(change: AccOptions): void;
  onLevel(level: number): void;
  /** A layer turned on or off. */
  onLayer?: (label: string, on: boolean) => void;
  alone: boolean;
  onAlone(): void;
  /** For the pianist: the song's sheet, when it has one to show. */
  onPianist?: () => void;
}) {
  const { open, onClose, acc, onInstrument, onStyle, onOptions, onLevel, onLayer, alone, onAlone, onPianist } = props;
  const layers = acc.layers ?? [];
  /** A row of choices, one picked. */
  const choices = <T extends string | number>(label: string, items: { value: T; label: string; hint?: string }[], value: T, pick: (v: T) => void) => (
    <View style={{ gap: 8 }}>
      {label ? <Text style={styles.kicker}>{label}</Text> : null}
      <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {items.map((it) => {
          const on = it.value === value;
          return (
            <Pressable
              key={String(it.value)}
              onPress={() => pick(it.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={[styles.choice, on && { borderColor: colors.link, backgroundColor: colors.accentTint }]}
            >
              <Text style={[styles.choiceText, on && { color: colors.link }]}>{it.label}</Text>
              {it.hint ? <Text style={[styles.hint, on && { color: colors.link }]}>{it.hint}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
  const toggle = (title: string, hint: string, value: boolean, change: (v: boolean) => void) => (
    <View style={styles.toggle}>
      <View style={{ flex: 1 }}>
        <Text style={styles.toggleTitle}>{title}</Text>
        <Text style={styles.small}>{hint}</Text>
      </View>
      <Switch value={value} onValueChange={change} accessibilityLabel={title} trackColor={{ true: colors.primary, false: colors.line }} />
    </View>
  );
  const styles = useStyles();
  const colors = useColors();
  const level = LEVELS.reduce((a, b) => (Math.abs(b.level - acc.level) < Math.abs(a.level - acc.level) ? b : a));
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Accompaniment"
      subtitle={
        acc.source === 'score'
          ? `Written in the original score for ${accName(acc, layers).toLowerCase()}. It moves with Tempo and Key.`
          : acc.own
            ? `SolfaScores plays this one from the song’s parts, in place of its own ${instrumentName(acc.own.instrument).toLowerCase()}.`
            : 'None is written for this song, so SolfaScores plays one from its own parts.'
      }
    >
      <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 16, paddingBottom: 8 }}>
        {acc.own || acc.source === 'made'
          ? choices<AccStyle | 'own'>(
              'STYLE',
              // A hymn's organ: that one (first, as it plays), or Gentle or Praise in its place. One written in the
              // score has no style (`own` is null for it): it plays only as written.
              acc.own
                ? [
                    { value: 'own', label: 'The song’s own', hint: instrumentName(acc.own.instrument).toLowerCase() },
                    ...ACC_STYLES.filter((x) => x.name !== 'hymn').map((x) => ({ value: x.name, label: x.label, hint: x.hint })),
                  ]
                : ACC_STYLES.map((x) => ({ value: x.name, label: x.label, hint: x.hint })),
              acc.source === 'score' ? 'own' : acc.style,
              onStyle,
            )
          : null}
        {acc.source === 'score'
          ? choices(
              layers.length ? `PLAY THE ${acc.label.toUpperCase()} ON` : 'PLAY IT ON',
              ACC_INSTRUMENTS.map((x) => ({ value: x.name, label: x.label })),
              acc.instrument,
              onInstrument,
            )
          : null}
        {layers.length && onLayer ? (
          <View style={{ gap: 8 }}>
            <Text style={styles.kicker}>WITH</Text>
            <View style={styles.choices}>
              {layers.map((l) => (
                <Pressable
                  key={l.label}
                  onPress={() => onLayer(l.label, !l.on)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: l.on }}
                  aria-checked={l.on}
                  accessibilityLabel={l.label}
                  style={[styles.choice, l.on && { borderColor: colors.link, backgroundColor: colors.accentTint }]}
                >
                  <Text style={[styles.choiceText, l.on && { color: colors.link }]}>{`${l.on ? '✓ ' : ''}${l.label}`}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        {choices(
          'LOUDNESS',
          LEVELS.map((l) => ({ value: l.level, label: l.label })),
          level.level,
          onLevel,
        )}
        {acc.ownIntroBars ? (
          <View style={{ gap: 8 }}>
            <Text style={styles.kicker}>INTRODUCTION</Text>
            <Text style={styles.small}>
              {`This song has its own introduction, ${acc.ownIntroBars === 1 ? 'a bar' : `${acc.ownIntroBars} bars`} written in the score, so it plays that one.`}
            </Text>
          </View>
        ) : acc.asWritten ? (
          <View style={{ gap: 8 }}>
            <Text style={styles.kicker}>INTRODUCTION</Text>
            <Text style={styles.small}>This song's accompaniment is written in its score, so it plays as written: it begins as the score does, with nothing added before it.</Text>
          </View>
        ) : (
          choices(
            'INTRODUCTION',
            [
              { value: 'none', label: 'None' },
              { value: 'last', label: 'Last line' },
              { value: 'first', label: 'First line' },
            ],
            acc.intro,
            (intro) => onOptions({ intro }),
          )
        )}
        {acc.intro !== 'none' && !acc.ownIntroBars && !acc.asWritten
          ? choices(
              '',
              [2, 4, 8].map((n) => ({ value: n, label: `${n} bars` })),
              acc.introBars,
              (introBars) => onOptions({ introBars }),
            )
          : null}
        {acc.verses > 1 ? (
          <>
            {toggle('Sing all verses', `The song again for each of its ${acc.verses} verses, the words shown as it goes`, acc.allVerses, (allVerses) => onOptions({ allVerses }))}
            {acc.allVerses
              ? choices(
                  'INTERLUDE BETWEEN VERSES',
                  [0, 2, 4, 8].map((n) => ({ value: n, label: n ? `${n} bars` : 'None' })),
                  acc.interlude,
                  (interlude) => onOptions({ interlude }),
                )
              : null}
          </>
        ) : null}
        {toggle('Chord names', 'Over the sol-fa, for keyboardists who play from chords', acc.chords, (chords) => onOptions({ chords }))}
        {toggle('Accompaniment only', 'Sing your part over it, with no voices playing', alone, () => onAlone())}
        {onPianist ? <Button label="For the pianist: the sheet ›" kind="ghost" onPress={onPianist} /> : null}
      </ScrollView>
    </BottomSheet>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 },
  rowOff: { opacity: 0.7 },
  title: { fontFamily: fonts.heavy, fontSize: 14.5, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 17, color: colors.muted },
  pill: { borderWidth: 1, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' },
  pillText: { fontFamily: fonts.bold, fontSize: 13, color: colors.ink },
  kicker: { fontFamily: fonts.heavy, fontSize: 11, letterSpacing: 1.2, color: colors.muted },
  choices: { flexDirection: 'row', gap: 8 },
  choice: { flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  choiceText: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.ink },
  hint: { fontFamily: fonts.body, fontSize: 11.5, color: colors.muted },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 },
  toggleTitle: { fontFamily: fonts.bold, fontSize: 15.5, color: colors.ink },
}));
