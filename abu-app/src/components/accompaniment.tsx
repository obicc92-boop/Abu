/**
 * The accompaniment on a song's page (the owner's yes to the mock-up, 1 December 2026; src/solfa/accompaniment.ts):
 * a row under the parts, on or off, with the instrument it plays on, and its options in a sheet: the instrument,
 * how loud, the accompaniment on its own (to sing a part over it), and For the pianist (the sheet, line by line).
 */
import { Pressable, Switch, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { ACC_INSTRUMENTS, type AccInstrument } from '@/solfa';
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
}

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
          {acc.source === 'score' ? `${acc.label} · from the score` : `Made by SolfaScores · ${instrumentName(acc.instrument)}`}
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
  onLevel(level: number): void;
  alone: boolean;
  onAlone(): void;
  /** For the pianist: the song's sheet, when it has one to show. */
  onPianist?: () => void;
}) {
  const { open, onClose, acc, onInstrument, onLevel, alone, onAlone, onPianist } = props;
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
          ? `Written in the original score for ${acc.label.toLowerCase()}. It moves with Tempo and Key.`
          : 'None is written for this song, so SolfaScores plays one from its own parts.'
      }
    >
      <View style={{ gap: 16 }}>
        <View style={{ gap: 8 }}>
          <Text style={styles.kicker}>PLAY IT ON</Text>
          <View style={styles.choices} accessibilityRole="radiogroup">
            {ACC_INSTRUMENTS.map((i) => {
              const on = acc.instrument === i.name;
              return (
                <Pressable
                  key={i.name}
                  onPress={() => onInstrument(i.name)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={[styles.choice, on && { borderColor: colors.link, backgroundColor: colors.accentTint }]}
                >
                  <Text style={[styles.choiceText, on && { color: colors.link }]}>{i.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={{ gap: 8 }}>
          <Text style={styles.kicker}>LOUDNESS</Text>
          <View style={styles.choices} accessibilityRole="radiogroup">
            {LEVELS.map((l) => {
              const on = l === level;
              return (
                <Pressable
                  key={l.label}
                  onPress={() => onLevel(l.level)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={[styles.choice, on && { borderColor: colors.link, backgroundColor: colors.accentTint }]}
                >
                  <Text style={[styles.choiceText, on && { color: colors.link }]}>{l.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.small}>Under the voices: soft enough to hear your part.</Text>
        </View>
        <View style={styles.toggle}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleTitle}>Accompaniment only</Text>
            <Text style={styles.small}>Sing your part over it, with no voices playing</Text>
          </View>
          <Switch value={alone} onValueChange={onAlone} accessibilityLabel="Accompaniment only" trackColor={{ true: colors.primary, false: colors.line }} />
        </View>
        {onPianist ? <Button label="For the pianist: the sheet ›" kind="ghost" onPress={onPianist} /> : null}
      </View>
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
  choice: { flex: 1, minHeight: 46, borderRadius: 12, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  choiceText: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.ink },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 },
  toggleTitle: { fontFamily: fonts.bold, fontSize: 15.5, color: colors.ink },
}));
