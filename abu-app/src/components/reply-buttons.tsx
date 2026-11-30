/**
 * "I will attend" and "I won't attend", side by side (the owner's words, 29 November 2026; they were "Going" and
 * "Can't come"); `light` for use on a feature card (the Sunrise, `hero`). With "I won't attend", `ReasonBox` under them says why.
 */
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import type { Reply } from '@/api/client';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

/** The most characters of a reason (the server keeps as many). */
const REASON_LENGTH = 300;

export function ReplyButtons({ value, onChange, light }: { value: Reply | null; onChange: (v: Reply) => void; light?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={[styles.seg, light && styles.segLight]}>
      {(
        [
          ['going', 'I will attend'],
          ['cant', 'I won’t attend'],
        ] as const
      ).map(([v, label]) => {
        const on = value === v;
        return (
          <Pressable
            key={v}
            onPress={() => onChange(v)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[styles.segBtn, on && (light ? styles.segOnLight : styles.segOn)]}
          >
            <Text style={[styles.segText, light && { color: colors.onHero }, on && { color: light ? colors.hero : colors.onInk }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Why you can't come (owner's request, 29 November 2026: "a space for someone who can't attend to write down
 * his/her excuse"), for your leader and your part's leader: written, then sent with Send; it can be changed later.
 */
export function ReasonBox({ saved, onSend, sending, light }: { saved: string | null; onSend(reason: string | null): void; sending?: boolean; light?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const [text, setText] = useState(saved ?? '');
  // What's been sent shows (a reply from another screen, or the server's tidy copy), unless something's being written.
  const [touched, setTouched] = useState(false);
  const [shown, setShown] = useState(saved);
  if (saved !== shown) {
    setShown(saved);
    if (!touched) setText(saved ?? '');
  }
  const changed = text.trim() !== (saved ?? '');
  const ink = light ? colors.onHero : colors.ink;
  return (
    <View style={styles.reason}>
      <Text style={[styles.reasonLabel, { color: light ? colors.onHeroSoft : colors.muted }]}>Why can’t you come? Only your leaders will see it. You don’t have to say.</Text>
      <TextInput
        value={text}
        onChangeText={(t) => {
          setTouched(true);
          setText(t);
        }}
        placeholder="e.g. I’m travelling that weekend"
        placeholderTextColor={light ? 'rgba(90,51,40,0.55)' : colors.placeholder}
        maxLength={REASON_LENGTH}
        multiline
        accessibilityLabel="Why you can’t come"
        style={[styles.reasonField, { color: ink, borderColor: light ? 'rgba(143,44,11,0.22)' : colors.line, backgroundColor: light ? 'rgba(255,255,255,0.7)' : colors.card }]}
      />
      {changed ? (
        <Pressable
          onPress={() => {
            setTouched(false);
            onSend(text.trim() || null);
          }}
          disabled={sending}
          accessibilityRole="button"
          style={[styles.send, light ? styles.segOnLight : styles.segOn, sending && { opacity: 0.6 }]}
        >
          <Text style={[styles.segText, { color: light ? colors.hero : colors.onInk }]}>{sending ? 'Sending…' : saved ? 'Send the change' : 'Send'}</Text>
        </Pressable>
      ) : saved ? (
        <Text style={[styles.reasonLabel, { color: light ? colors.onHeroSoft : colors.muted }]}>Sent. You can change it any time.</Text>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  seg: { flexDirection: 'row', gap: 6, backgroundColor: colors.sand, borderRadius: 12, padding: 4 },
  segLight: { backgroundColor: 'rgba(255,255,255,0.55)' },
  segBtn: { flex: 1, minHeight: 42, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.ink },
  segOnLight: { backgroundColor: colors.onHero },
  segText: { fontFamily: fonts.heavy, fontSize: 14.5, color: colors.ink },
  reason: { gap: 6 },
  reasonLabel: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 17 },
  reasonField: { minHeight: 64, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontFamily: fonts.body, fontSize: 15, textAlignVertical: 'top' },
  send: { alignSelf: 'flex-start', minHeight: 38, paddingHorizontal: 18, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
}));
