/**
 * The sol-fa keypad: every symbol of the notation a tap away, in place of the phone's keyboard, which keeps
 * the octave mark out of easy reach (owner's request, 20 November 2026). It sends keys (lib/solfa-keys.ts) to
 * the field being edited, which keeps its cursor: a key is pressed without taking the focus from the field.
 * The sharps and flats have a row of their own under the notes. Used to fix a scanned line (`bridge`: an "="
 * key for the bridge notes sheets print) and to write a song (`parts`: keys for the parts' names and a new line;
 * `keyChange`: a key to change key; `section`: a key for the section starting at the lines being written), with Undo beside delete where the screen keeps what's written (`onUndo`). Marks, on both, opens the musical markings (dynamics, tempo, and the repeats
 * and jumps) in place of the keys; a slur is a key of its own. While the phone's keyboard is in use instead, `PhoneKeyboardBar` sits over
 * it, to come back.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View, type ViewInstance } from 'react-native';
import Svg, { Circle, Path, Polyline } from 'react-native-svg';

import { type Key } from '@/lib/solfa-keys';
import { KEY_NAMES, SECTION_CHOICES, SIGN_LOOKS, type SignName } from '@/solfa';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { CodaSign, RepeatBarSign, SegnoSign } from './repeat-signs';
import { MAX_WIDTH } from './ui';

const NOTES = ['d', 'r', 'm', 'f', 's', 'l', 't'];
/**
 * Sharpened (raised) and flattened (lowered) notes, as docs/solfa-format.md lists them: always on show, under
 * the notes (owner's request, 20 November 2026; they were behind a ♯♭ key before).
 */
const RAISED = ['de', 're', 'fe', 'se', 'le'];
const LOWERED = ['ra', 'ma', 'lo', 'ta'];
/** Marks, with what each is called under it. */
const MARKS: { insert: string; label: string; caption: string }[] = [
  { insert: "'", label: "'", caption: 'high' },
  { insert: '1', label: '₁', caption: 'low' },
  { insert: '-', label: '–', caption: 'hold' },
  { insert: 'x', label: 'x', caption: 'rest' },
  { insert: '.', label: '.', caption: '½ beat' },
  { insert: ',', label: ',', caption: '¼ beat' },
];
const BEATS: { insert: string; label: string; caption: string }[] = [
  { insert: ':', label: ':', caption: 'beat' },
  { insert: '/', label: '/', caption: 'half bar' },
  { insert: '|', label: '|', caption: 'bar line' },
  { insert: ' ', label: '␣', caption: 'space' },
];
/** A bridge note as sheets print it, where the key changes inside a line: the old name, =, the new (s=d). */
const BRIDGE = { insert: '=', label: '=', caption: 'bridge' };
const PARTS = ['S', 'A', 'T', 'B', 'W'];

/**
 * Musical markings, behind the Marks key (21 November 2026, as the reader learnt them): each is written in braces
 * before the note it starts on (`{p}d`), as src/solfa/expressions.ts reads them, and shown as a sheet prints it.
 */
interface Marking {
  insert: string;
  label: string;
  /** What a screen reader says. */
  said: string;
  /** Dynamics and accents in bold italic, gradual changes in italic, tempo words in bold; a hairpin drawn. */
  face: 'loud' | 'italic' | 'tempo' | 'hairpin';
}

/**
 * Repeats and jumps, behind the Marks panel's Repeats tab (owner's request, 21 November 2026: "DC or to repeat…
 * find how to use it"), as src/solfa/repeats.ts reads them. Signs go before the note they mark, as the markings
 * do; jumps and ends at the end of the bar the cursor is in (lib/solfa-keys.ts puts them before its bar line).
 */
interface RepeatKey {
  insert: string;
  /** What the key shows: a word, or a sign drawn (`draw`), with a word under it. */
  label: string;
  draw?: 'segno' | 'coda' | 'start' | 'end' | 'tocoda';
  caption?: string;
  said: string;
}
const REPEAT_SIGNS: RepeatKey[] = [
  { insert: '{segno}', label: 'segno', draw: 'segno', caption: 'segno', said: 'Segno sign: where D.S. goes back to' },
  { insert: '{coda}', label: 'coda', draw: 'coda', caption: 'coda', said: 'Coda sign: where the coda starts' },
  { insert: '{|:}', label: '|:', draw: 'start', caption: 'repeat from', said: 'Start repeat' },
  { insert: '{1.}', label: '1.', caption: '1st time', said: 'First ending' },
  { insert: '{2.}', label: '2.', caption: '2nd time', said: 'Second ending' },
];
const REPEAT_JUMPS: RepeatKey[] = [
  { insert: '{D.S.}', label: 'D.S.', caption: 'to segno', said: 'D.S., Dal Segno: back to the segno' },
  { insert: '{D.S. al Fine}', label: 'D.S.', caption: 'al Fine', said: 'D.S. al Fine: back to the segno, then end at Fine' },
  { insert: '{D.C.}', label: 'D.C.', caption: 'to start', said: 'D.C., Da Capo: back to the start' },
  { insert: '{D.C. al Fine}', label: 'D.C.', caption: 'al Fine', said: 'D.C. al Fine: back to the start, then end at Fine' },
];
const REPEAT_ENDS: RepeatKey[] = [
  { insert: '{Fine}', label: 'Fine', caption: 'the end', said: 'Fine: where it ends after D.S. or D.C.' },
  { insert: '{to coda}', label: 'To', draw: 'tocoda', caption: 'to coda', said: 'To Coda: after D.S. or D.C., on to the coda from here' },
  { insert: '{:|}', label: ':|', draw: 'end', caption: 'repeat', said: 'End repeat: back to the start repeat' },
];
const DYNAMICS: Marking[] = [
  ['pp', 'pianissimo'],
  ['p', 'piano'],
  ['mp', 'mezzo-piano'],
  ['mf', 'mezzo-forte'],
  ['f', 'forte'],
  ['ff', 'fortissimo'],
].map(([text, said]) => ({ insert: `{${text}}`, label: text, said, face: 'loud' }));
/** Each word beside its hairpin, the wedge a sheet draws for it (written where the wedge starts). */
const CHANGES: Marking[] = [
  { insert: '{cresc}', label: 'cresc.', said: 'crescendo, getting louder', face: 'italic' },
  { insert: '{<}', label: '<', said: 'Hairpin, getting louder', face: 'hairpin' },
  { insert: '{dim}', label: 'dim.', said: 'diminuendo, getting softer', face: 'italic' },
  { insert: '{>}', label: '>', said: 'Hairpin, getting softer', face: 'hairpin' },
  { insert: '{sfz}', label: 'sfz', said: 'sforzando, one note accented', face: 'loud' },
];
const TEMPO_CHANGES: Marking[] = [
  { insert: '{rit}', label: 'rit.', said: 'ritardando, slowing down', face: 'italic' },
  { insert: '{accel}', label: 'accel.', said: 'accelerando, getting faster', face: 'italic' },
  { insert: '{a tempo}', label: 'a tempo', said: 'a tempo, back to speed', face: 'italic' },
];
const TEMPOS: Marking[] = ['Largo', 'Adagio', 'Andante', 'Moderato', 'Allegro'].map((word) => ({ insert: `{${word}}`, label: word, said: word, face: 'tempo' }));
/** Beats a minute, written as sheets print a metronome mark: `{M. 72}`. Behind More, with the directions. */
const METRONOME = [60, 72, 84, 96, 108, 120];
/**
 * Behind More, to keep the panel short (the owner, 2 December 2026: "let's also find a way to include them in our
 * solfa notation dictionary so as composers write their songs in solfa they can apply them"): more tempo words and
 * changes, more dynamics, and the directions, each played as it says (src/solfa/expressions.ts).
 */
const MORE_TEMPOS: Marking[] = [
  ...['Grave', 'Larghetto', 'Maestoso', 'Allegretto', 'Vivace', 'Presto'].map((word): Marking => ({ insert: `{${word}}`, label: word, said: word, face: 'tempo' })),
  { insert: '{rall}', label: 'rall.', said: 'rallentando, slowing down', face: 'italic' },
  { insert: '{allargando}', label: 'allarg.', said: 'allargando, broader, slower and fuller', face: 'italic' },
  { insert: '{meno mosso}', label: 'meno mosso', said: 'meno mosso, slower', face: 'italic' },
  { insert: '{più mosso}', label: 'più mosso', said: 'più mosso, faster', face: 'italic' },
  { insert: '{Tempo I}', label: 'Tempo I', said: 'Tempo primo, back to the first speed', face: 'tempo' },
];
const MORE_DYNAMICS: Marking[] = [
  { insert: '{ppp}', label: 'ppp', said: 'pianississimo, as soft as can be', face: 'loud' },
  { insert: '{fff}', label: 'fff', said: 'fortississimo, as loud as can be', face: 'loud' },
  { insert: '{fp}', label: 'fp', said: 'forte-piano, loud then at once soft', face: 'loud' },
  { insert: '{subito p}', label: 'sub. p', said: 'subito piano, suddenly soft', face: 'italic' },
  { insert: '{sotto voce}', label: 'sotto voce', said: 'sotto voce, very softly', face: 'italic' },
  { insert: '{morendo}', label: 'morendo', said: 'morendo, dying away', face: 'italic' },
];
const DIRECTIONS: Marking[] = [
  ['dolce', 'sweetly, softly'],
  ['legato', 'smoothly'],
  ['cantabile', 'in a singing way'],
  ['espressivo', 'with expression'],
  ['tranquillo', 'calmly'],
  ['staccato', 'short and detached'],
  ['marcato', 'every note stressed'],
  ['pesante', 'heavily'],
  ['animato', 'with life'],
  ['con moto', 'with movement'],
  ['con brio', 'with vigour'],
  ['leggiero', 'lightly'],
].map(([word, means]) => ({ insert: `{${word}}`, label: word, said: `${word}, ${means}`, face: 'italic' }));
/** Signs on one note, written just before it: their own tab, each drawn as sheets print it. */
interface SignKey {
  insert: string;
  sign: SignName;
  caption: string;
  said: string;
}
const NOTE_SIGNS: SignKey[] = [
  { insert: '{pause}', sign: 'pause', caption: 'pause', said: 'Pause, fermata: hold the note longer' },
  { insert: '{lunga pausa}', sign: 'pause', caption: 'long pause', said: 'Lunga pausa: hold the note much longer' },
  { insert: '{breath}', sign: 'breath', caption: 'breath', said: 'Breath: a breath before this note' },
  { insert: '{caesura}', sign: 'caesura', caption: 'caesura', said: 'Caesura: a short silence before this note' },
];
const ARTICULATIONS: SignKey[] = [
  { insert: '{stacc}', sign: 'staccato', caption: 'staccato', said: 'Staccato: short' },
  { insert: '{staccatissimo}', sign: 'staccatissimo', caption: 'very short', said: 'Staccatissimo: very short' },
  { insert: '{accent}', sign: 'accent', caption: 'accent', said: 'Accent: stress this note' },
  { insert: '{ten}', sign: 'tenuto', caption: 'tenuto', said: 'Tenuto: hold it its full length' },
  { insert: '{marc}', sign: 'marcato', caption: 'marcato', said: 'Marcato: strongly stressed' },
];

/** When the keys were last touched: a field's blur just then isn't the person leaving it (unless it was Done). */
let lastTouch = 0;
export const keysJustTouched = () => Date.now() - lastTouch < 700;
/** Done: the person is leaving the field, so its blur isn't undone. */
const leaving = (onDone: () => void) => () => {
  lastTouch = 0;
  onDone();
};

/**
 * Touching the keys mustn't take the focus from the field being edited, or the field closes and the keys go
 * with it (as they did on the owner's phone after every key, 20 November 2026). A tap moves the focus as the
 * touch ends; the touch is cancelled on the keys themselves so it doesn't. (Cancelling it in a key's own
 * handler did nothing on a phone: the browser treats those touch handlers as ones that can't cancel.) The keys
 * act as they're touched, as a phone's keyboard does.
 */
function useHoldFocus() {
  const ref = useRef<ViewInstance>(null);
  useEffect(() => {
    const node = ref.current as unknown as { addEventListener?: HTMLElement['addEventListener']; removeEventListener?: HTMLElement['removeEventListener'] } | null;
    if (!node?.addEventListener || !node.removeEventListener) return;
    const hold = (e: Event) => {
      lastTouch = Date.now();
      if (e.cancelable) e.preventDefault();
    };
    node.addEventListener('touchstart', hold, { passive: false });
    node.addEventListener('mousedown', hold);
    return () => {
      node.removeEventListener?.('touchstart', hold);
      node.removeEventListener?.('mousedown', hold);
    };
  }, []);
  return ref;
}

/** The lines of music a section being written would start at: their number, and the section there now. */
export interface SectionPlace {
  line: number;
  /** The section starting there, or null. */
  current: string | null;
  /** The section the lines carry on without one of their own, or null. */
  carriesOn: string | null;
}

/** Where a key change being written would start: the bar (null at the song's start) and the key there. */
export interface KeyPlace {
  bar: number | null;
  doh: string;
}

export function SolfaKeypad({
  onKey,
  onDone,
  onKeyboard,
  parts = false,
  bridge = false,
  keyChange,
  section,
  onUndo,
  canUndo = false,
}: {
  onKey(key: Key): void;
  onDone(): void;
  /** Undo (src/lib/undo.ts): takes back the last change to the row being written in; dimmed while there's none. */
  onUndo?(): void;
  canUndo?: boolean;
  onKeyboard?(): void;
  parts?: boolean;
  bridge?: boolean;
  /** Writing a song: "Key" picks a new key for the lines of music the cursor is in (`where` says which bar). */
  keyChange?: { where(): KeyPlace; pick(name: string): void };
  /** Writing a song as text: "Section" picks the section starting at the lines of music the cursor is in. */
  section?: { where(): SectionPlace; pick(name: string | null): void };
}) {
  const styles = useStyles();
  const hold = useHoldFocus();
  const insert = (text: string) => onKey({ insert: text });
  const [place, setPlace] = useState<KeyPlace | null>(null);
  const [sectionPlace, setSectionPlace] = useState<SectionPlace | null>(null);
  const [marking, setMarking] = useState(false);
  const beats = bridge ? [...BEATS.slice(0, 3), BRIDGE, BEATS[3]] : BEATS;
  return (
    <View ref={hold} style={styles.pad} accessibilityLabel="Sol-fa keypad">
      {marking ? (
        <MarksPanel
          onPick={(text) => {
            insert(text);
            setMarking(false);
          }}
          onCancel={() => setMarking(false)}
        />
      ) : sectionPlace && section ? (
        // Picking the section starting at the lines the cursor is in (owner's request, 21 November 2026).
        <>
          <Text style={styles.heading}>Section from line {sectionPlace.line}</Text>
          <Text style={styles.hint}>
            {sectionPlace.current ? `${sectionPlace.current} starts here now.` : sectionPlace.carriesOn ? `It carries on ${sectionPlace.carriesOn} now.` : 'No section here yet.'} Tap one:
          </Text>
          {sectionRows(sectionPlace.current).map((row, r) => (
            <View key={r} style={styles.row}>
              {row.map((name) => (
                <KeyButton
                  key={name}
                  label={name}
                  onPress={() => {
                    section.pick(name);
                    setSectionPlace(null);
                  }}
                  word
                  on={name === sectionPlace.current}
                />
              ))}
            </View>
          ))}
          <View style={styles.row}>
            <KeyButton
              label={sectionPlace.carriesOn ? `None: carry on ${sectionPlace.carriesOn}` : 'No section'}
              onPress={() => {
                section.pick(null);
                setSectionPlace(null);
              }}
              word
              on={!sectionPlace.current}
            />
            <KeyButton label="Cancel" onPress={() => setSectionPlace(null)} word />
          </View>
        </>
      ) : place && keyChange ? (
        // Picking a new key: plainly where it starts, and doh there now.
        <>
          <Text style={styles.heading}>{place.bar ? `New key from bar ${place.bar}` : 'The song’s key'}</Text>
          <Text style={styles.hint}>Doh is now {place.doh}. Tap the new doh:</Text>
          {[KEY_NAMES.slice(0, 6), KEY_NAMES.slice(6)].map((row, r) => (
            <View key={r} style={styles.row}>
              {row.map((k) => (
                <KeyButton
                  key={k}
                  label={k}
                  accessibilityLabel={`Doh is ${k}`}
                  onPress={() => {
                    keyChange.pick(k);
                    setPlace(null);
                  }}
                  note
                  on={k === place.doh}
                />
              ))}
            </View>
          ))}
          <View style={styles.row}>
            <KeyButton label="Cancel" onPress={() => setPlace(null)} word />
          </View>
        </>
      ) : (
        <>
          {parts ? (
            <View style={styles.row}>
              {PARTS.map((p) => (
                <KeyButton key={p} label={p} caption={p === 'W' ? 'words' : 'part'} onPress={() => insert(`${p}  `)} small />
              ))}
              <KeyButton label="↵" caption="new line" onPress={() => insert('\n')} small />
              {keyChange ? <KeyButton label="Key" caption="change" onPress={() => setPlace(keyChange.where())} accessibilityLabel="Change key" small /> : null}
              {section ? <KeyButton label="§" caption="section" onPress={() => setSectionPlace(section.where())} accessibilityLabel="Section: verse, chorus, refrain" small /> : null}
            </View>
          ) : null}
          <View style={styles.row}>
            {NOTES.map((n) => (
              <KeyButton key={n} label={n} onPress={() => insert(n)} note />
            ))}
          </View>
          <View style={styles.row}>
            {RAISED.map((n) => (
              <KeyButton key={n} label={n} caption="♯" onPress={() => insert(n)} accessibilityLabel={`${n}, sharp`} note narrow />
            ))}
            <View style={styles.split} />
            {LOWERED.map((n) => (
              <KeyButton key={n} label={n} caption="♭" onPress={() => insert(n)} accessibilityLabel={`${n}, flat`} note narrow />
            ))}
          </View>
          <View style={styles.row}>
            {MARKS.map((m) => (
              <KeyButton key={m.caption} label={m.label} caption={m.caption} onPress={() => insert(m.insert)} />
            ))}
            {/* A slur: "(" before its first note, then ")" after its last (lib/solfa-keys.ts knows which). */}
            <KeyButton label="( )" caption="slur" onPress={() => onKey('slur')} accessibilityLabel="Slur: notes sung to one syllable" />
          </View>
          <View style={styles.row}>
            {beats.map((b) => (
              <KeyButton key={b.caption} label={b.label} caption={b.caption} onPress={() => insert(b.insert)} />
            ))}
            <KeyButton label="⌫" caption="delete" onPress={() => onKey('erase')} accessibilityLabel="Delete" />
            {onUndo ? <KeyButton label="↶" caption="undo" onPress={onUndo} off={!canUndo} accessibilityLabel="Undo" /> : null}
          </View>
          <View style={styles.row}>
            <KeyButton label="◀" onPress={() => onKey('left')} accessibilityLabel="Cursor left" />
            <KeyButton label="▶" onPress={() => onKey('right')} accessibilityLabel="Cursor right" />
            {keyChange && !parts ? <KeyButton label="Key" caption="change" onPress={() => setPlace(keyChange.where())} accessibilityLabel="Change key" /> : null}
            <KeyButton label="p f" caption="marks" face="loud" onPress={() => setMarking(true)} accessibilityLabel="Marks: dynamics, tempo, signs such as the pause, and repeats" />
            {onKeyboard ? <KeyButton label="ABC" caption="keyboard" onPress={onKeyboard} /> : null}
            <KeyButton label="Done" onPress={leaving(onDone)} done />
          </View>
        </>
      )}
    </View>
  );
}

/** The section names on the keypad, four to a row, with one a sheet printed that isn't among them ("Verse 2"). */
function sectionRows(current: string | null): string[][] {
  const names: string[] = [...SECTION_CHOICES];
  if (current && !names.includes(current)) names.push(current);
  return [names.slice(0, 4), names.slice(4)];
}

/**
 * The musical markings, in place of the keys: one tapped is written at the cursor (lib/solfa-keys.ts puts it
 * before the note the cursor is in) and the keys come back. Each group is named over its keys; the directions
 * and the metronome (usually written once, at the song's start) are behind More, so the panel is about as tall
 * as the keys.
 */
function MarksPanel({ onPick, onCancel }: { onPick(text: string): void; onCancel(): void }) {
  const styles = useStyles();
  const colors = useColors();
  const [more, setMore] = useState(false);
  const [tab, setTab] = useState<'marks' | 'signs' | 'repeats'>('marks');
  const repeats = tab === 'repeats';
  const keys = (marks: Marking[], third = false) =>
    marks.map((m) => <KeyButton key={m.insert} label={m.label} face={m.face} third={third} onPress={() => onPick(m.insert)} accessibilityLabel={m.said} />);
  const signKeys = (signs: SignKey[]) =>
    signs.map((m) => (
      <KeyButton key={m.insert} label={<SignDrawn sign={m.sign} color={colors.ink} />} face="sign" caption={m.caption} onPress={() => onPick(m.insert)} accessibilityLabel={m.said} />
    ));
  // Three tabs: the markings (dynamics, tempo), the signs on notes, and the repeats and jumps.
  const tabs = (
    <View style={styles.tabs} accessibilityRole="tablist">
      {[
        { on: tab === 'marks', label: 'Dynamics, tempo', pick: () => setTab('marks') },
        { on: tab === 'signs', label: 'Signs', pick: () => setTab('signs') },
        { on: repeats, label: 'Repeats', pick: () => setTab('repeats') },
      ].map((t) => (
        <Pressable
          key={t.label}
          onPressIn={t.pick}
          focusable={false}
          accessibilityRole="tab"
          accessibilityState={{ selected: t.on }}
          style={[styles.tab, t.on && styles.tabOn]}
        >
          <Text style={[styles.tabText, t.on && styles.tabTextOn]}>{t.label}</Text>
        </Pressable>
      ))}
    </View>
  );
  if (repeats) return <RepeatsPanel tabs={tabs} onPick={onPick} onCancel={onCancel} />;
  if (tab === 'signs') {
    return (
      <>
        {tabs}
        <View style={styles.group}>
          <Text style={styles.groupName}>On a note</Text>
          <View style={styles.row}>{signKeys(NOTE_SIGNS)}</View>
        </View>
        <View style={styles.group}>
          <Text style={styles.groupName}>How it’s sung</Text>
          <View style={styles.row}>{signKeys(ARTICULATIONS)}</View>
        </View>
        <View style={[styles.row, styles.marksFoot]}>
          <Text style={styles.marksHint}>Put the cursor just before the note it marks.</Text>
          <KeyButton label="Cancel" onPress={onCancel} word small />
        </View>
      </>
    );
  }
  if (more) {
    return (
      <ScrollView style={{ maxHeight: 330 }} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="always">
        <View style={styles.group}>
          <Text style={styles.groupName}>More tempo</Text>
          <View style={[styles.row, styles.wrapRow]}>{keys(MORE_TEMPOS, true)}</View>
        </View>
        <View style={styles.group}>
          <Text style={styles.groupName}>More loudness</Text>
          <View style={[styles.row, styles.wrapRow]}>{keys(MORE_DYNAMICS, true)}</View>
        </View>
        <View style={styles.group}>
          <Text style={styles.groupName}>Directions, played as they say</Text>
          <View style={[styles.row, styles.wrapRow]}>{keys(DIRECTIONS, true)}</View>
        </View>
        <View style={styles.group}>
          <Text style={styles.groupName}>Metronome ♩ =</Text>
          <View style={styles.row}>
            {METRONOME.map((n) => (
              <KeyButton key={n} label={String(n)} onPress={() => onPick(`{M. ${n}}`)} accessibilityLabel={`Metronome, ${n} beats a minute`} />
            ))}
          </View>
        </View>
        <View style={styles.row}>
          <KeyButton label="Back" onPress={() => setMore(false)} accessibilityLabel="Back to the marks" word small />
          <KeyButton label="Cancel" onPress={onCancel} word small />
        </View>
      </ScrollView>
    );
  }
  return (
    <>
      {tabs}
      <View style={styles.group}>
        <Text style={styles.groupName}>Dynamics</Text>
        <View style={styles.row}>{keys(DYNAMICS)}</View>
      </View>
      <View style={styles.group}>
        <Text style={styles.groupName}>Changes</Text>
        <View style={styles.row}>{keys(CHANGES)}</View>
      </View>
      <View style={styles.group}>
        <Text style={styles.groupName}>Tempo</Text>
        <View style={styles.rows}>
          <View style={styles.row}>{keys(TEMPO_CHANGES)}</View>
          <View style={styles.row}>{keys(TEMPOS)}</View>
        </View>
      </View>
      <View style={[styles.row, styles.marksFoot]}>
        <Text style={styles.marksHint}>Put the cursor just before the note it starts on.</Text>
        <KeyButton label="More…" onPress={() => setMore(true)} accessibilityLabel="More marks: more tempo words and dynamics, directions such as dolce, and the metronome" word small />
        <KeyButton label="Cancel" onPress={onCancel} word small />
      </View>
    </>
  );
}

/**
 * The repeats and jumps, in the Marks panel's Repeats tab: the signs (segno, coda, start repeat, first and second
 * endings), the jumps back (D.S., D.C., plain or al Fine), and the ends (Fine, To Coda, end repeat). The signs
 * are drawn as sheets print them.
 */
function RepeatsPanel({ tabs, onPick, onCancel }: { tabs: ReactNode; onPick(text: string): void; onCancel(): void }) {
  const styles = useStyles();
  const colors = useColors();
  const keys = (marks: RepeatKey[]) =>
    marks.map((m) => {
      const drawn =
        m.draw === 'segno' ? (
          <SegnoSign size={22} color={colors.ink} />
        ) : m.draw === 'coda' ? (
          <CodaSign size={22} color={colors.ink} />
        ) : m.draw === 'start' || m.draw === 'end' ? (
          <RepeatBarSign end={m.draw === 'end'} size={20} color={colors.ink} />
        ) : m.draw === 'tocoda' ? (
          <View style={styles.toCoda}>
            <Text style={[styles.label, styles.italicLabel]}>To</Text>
            <CodaSign size={18} color={colors.ink} />
          </View>
        ) : null;
      return (
        <KeyButton
          key={m.insert}
          label={drawn ?? m.label}
          face={drawn ? 'sign' : 'italic'}
          caption={m.caption}
          onPress={() => onPick(m.insert)}
          accessibilityLabel={m.said}
        />
      );
    });
  return (
    <>
      {tabs}
      <View style={styles.group}>
        <Text style={styles.groupName}>Signs, before the note they mark</Text>
        <View style={styles.row}>{keys(REPEAT_SIGNS)}</View>
      </View>
      <View style={styles.group}>
        <Text style={styles.groupName}>Jumps and ends, at the end of the bar</Text>
        <View style={styles.rows}>
          <View style={styles.row}>{keys(REPEAT_JUMPS)}</View>
          <View style={styles.row}>{keys(REPEAT_ENDS)}</View>
        </View>
      </View>
      <View style={[styles.row, styles.marksFoot]}>
        <Text style={styles.marksHint}>A jump goes before the bar line of the bar the cursor is in.</Text>
        <KeyButton label="Cancel" onPress={onCancel} word small />
      </View>
    </>
  );
}

/** A sign on a note as sheets print it, for its key: the pause's arc and dot, or its character (src/solfa: SIGN_LOOKS). */
function SignDrawn({ sign, color }: { sign: SignName; color: string }) {
  const styles = useStyles();
  if (sign === 'pause') {
    return (
      <Svg width={26} height={16} viewBox="0 0 22 13">
        <Path d="M2 12.2C2 3.6 20 3.6 20 12.2" stroke={color} strokeWidth={2} strokeLinecap="round" fill="none" />
        <Circle cx={11} cy={10.2} r={1.9} fill={color} />
      </Svg>
    );
  }
  return <Text style={[styles.label, styles.signLabel, { color }]}>{SIGN_LOOKS[sign].glyph}</Text>;
}

/** A hairpin as a sheet draws it: a long thin wedge, opening (getting louder) or closing (getting softer). */
function Hairpin({ opening }: { opening: boolean }) {
  const colors = useColors();
  const points = opening ? '30,2 2,8 30,14' : '2,2 30,8 2,14';
  return (
    <Svg width={32} height={16} viewBox="0 0 32 16">
      <Polyline points={points} fill="none" stroke={colors.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * Over the phone's keyboard while it's in use for a row of notes (for words, say): the way back to the sol-fa
 * keys, and Done (owner's request, 20 November 2026: there was no way back).
 */
export function PhoneKeyboardBar({ onSolfaKeys, onDone }: { onSolfaKeys(): void; onDone(): void }) {
  const styles = useStyles();
  const hold = useHoldFocus();
  return (
    <View ref={hold} style={[styles.pad, styles.row]} accessibilityLabel="Keyboard choice">
      <KeyButton label="♪ Sol-fa keys" onPress={onSolfaKeys} word />
      <KeyButton label="Done" onPress={leaving(onDone)} done />
    </View>
  );
}

function KeyButton({
  label,
  caption,
  onPress,
  note,
  narrow,
  small,
  done,
  word,
  on,
  face,
  off,
  third,
  accessibilityLabel,
}: {
  label: ReactNode;
  caption?: string;
  onPress(): void;
  note?: boolean;
  /** A key in the row of nine sharps and flats. */
  narrow?: boolean;
  small?: boolean;
  done?: boolean;
  /** A word, not a symbol: set in the app's own type. */
  word?: boolean;
  /** The one chosen now. */
  on?: boolean;
  /** A musical marking, set as sheets print it (`Marking['face']`), or a sign drawn (`label` is the drawing). */
  face?: Marking['face'] | 'sign';
  /** Nothing to do now (Undo with nothing to undo): dimmed, and a tap does nothing. */
  off?: boolean;
  /** In a group of words that wrap: three to a row. */
  third?: boolean;
  accessibilityLabel?: string;
}) {
  const styles = useStyles();
  const colors = useColors();
  const color = done ? colors.onPrimary : on ? colors.onInk : undefined;
  const touched = useRef(false);
  return (
    <Pressable
      onPressIn={() => {
        touched.current = true;
        if (!off) onPress();
      }}
      onPressOut={() => setTimeout(() => (touched.current = false), 400)}
      onPress={() => {
        if (!touched.current && !off) onPress();
      }}
      focusable={false}
      accessibilityRole="button"
      // Said as off, and no press (the pad around it still keeps the field's focus).
      disabled={off}
      accessibilityLabel={accessibilityLabel ?? (caption ? `${String(label)} ${caption}` : String(label))}
      style={({ pressed }) => [styles.key, third && styles.thirdKey, note && styles.noteKey, narrow && styles.narrowKey, small && styles.smallKey, done && styles.doneKey, on && styles.onKey, off && styles.offKey, pressed && !off && styles.pressed]}
    >
      {face === 'hairpin' ? (
        <Hairpin opening={label === '<'} />
      ) : face === 'sign' ? (
        label
      ) : (
        <Text style={[styles.label, note && styles.noteLabel, narrow && styles.narrowLabel, (done || word) && styles.doneLabel, face && styles[`${face}Label`], color ? { color } : null]}>
          {label}
        </Text>
      )}
      {caption ? <Text style={[styles.caption, narrow && styles.narrowCaption, color ? { color } : null]}>{caption}</Text> : null}
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  // Smaller keys since the sharps and flats got a row of their own (owner's request, 20 November 2026): about
  // as tall as before, with one row more.
  pad: { gap: 5, paddingHorizontal: 6, paddingTop: 6, paddingBottom: 8, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  row: { flexDirection: 'row', gap: 5 },
  /** A group with more keys than a row holds: they wrap, each as wide as its word. */
  wrapRow: { flexWrap: 'wrap' },
  thirdKey: { flexGrow: 1, flexShrink: 0, flexBasis: '31%' },
  key: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 3,
    // No text selection or the browser's tap highlight on a key.
    ...({ userSelect: 'none', WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation' } as object),
  },
  noteKey: { minHeight: 44, backgroundColor: colors.board, borderColor: colors.board },
  narrowKey: { minHeight: 40, paddingVertical: 2 },
  smallKey: { minHeight: 34 },
  doneKey: { flex: 1.4, backgroundColor: colors.primary, borderColor: colors.primary },
  onKey: { backgroundColor: colors.ink, borderColor: colors.ink },
  pressed: { opacity: 0.6 },
  offKey: { opacity: 0.35 },
  /** The gap between the sharps and the flats. */
  split: { width: 4 },
  label: { fontFamily: fonts.mono, fontSize: 17, lineHeight: 20, color: colors.ink },
  noteLabel: { fontSize: 21, lineHeight: 24 },
  narrowLabel: { fontSize: 16, lineHeight: 18 },
  doneLabel: { fontFamily: fonts.heavy, fontSize: 15 },
  caption: { fontFamily: fonts.body, fontSize: 10, lineHeight: 12, color: colors.muted },
  heading: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, color: colors.ink, paddingHorizontal: 2, paddingTop: 2 },
  hint: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: colors.muted, paddingHorizontal: 2 },
  narrowCaption: { fontSize: 11, lineHeight: 12 },
  // The markings: a dynamic as a sheet prints it, bold italic; cresc., dim., rit. in italic; tempo words in bold
  // (small enough for "Moderato" on a narrow phone).
  loudLabel: { fontFamily: fonts.heavy, fontStyle: 'italic', fontSize: 18, lineHeight: 21 },
  italicLabel: { fontFamily: fonts.bold, fontStyle: 'italic', fontSize: 14, lineHeight: 18 },
  signLabel: { fontFamily: fonts.heavy, fontSize: 19, lineHeight: 22 },
  tempoLabel: { fontFamily: fonts.bold, fontSize: 12.5, lineHeight: 16 },
  /** A group of markings with its name over its keys. */
  group: { gap: 2 },
  rows: { gap: 5 },
  groupName: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 13, color: colors.muted, paddingHorizontal: 2 },
  marksFoot: { alignItems: 'center' },
  // The Marks panel's tabs: the markings, and the repeats and jumps.
  tabs: { flexDirection: 'row', gap: 6, paddingHorizontal: 2, paddingBottom: 1 },
  tab: {
    height: 28,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...({ userSelect: 'none', WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation' } as object),
  },
  tabOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  tabText: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.ink },
  tabTextOn: { color: colors.onInk },
  toCoda: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  marksHint: { flex: 2.6, fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: colors.muted, paddingHorizontal: 2 },
}));
