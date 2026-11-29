/**
 * Undo, wherever something is being changed (owner's request, 29 November 2026: "add undo button at every point
 * where someone is making an edit… that has happened to me so many times"): a pill that takes back the last change,
 * saying what it was when that helps ("Removed Amazing Grace"). `AboveFooter` floats it just over a page's footer
 * (the player or the keys), on the left, so it's in reach wherever the page is scrolled to.
 */
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { UndoIcon } from './icons';

export function UndoButton({ onUndo, what, busy = false }: { onUndo(): void; what?: string | null; busy?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={[styles.pill, !what && styles.alone]} accessibilityLiveRegion="polite">
      {what ? (
        <Text style={styles.what} numberOfLines={1}>
          {what}
        </Text>
      ) : null}
      <Pressable
        onPress={onUndo}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={what ? `Undo: ${what}` : 'Undo the last change'}
        hitSlop={8}
        style={({ pressed }) => [styles.button, pressed && styles.pressed, busy && styles.busy]}
      >
        <UndoIcon size={16} color={colors.ink} />
        <Text style={styles.label}>Undo</Text>
      </Pressable>
    </View>
  );
}

/** Floats over the top edge of the page's footer, on the left (put it inside the footer). */
export function AboveFooter({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.above} pointerEvents="box-none">
      {children}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  above: { position: 'absolute', left: 12, right: 12, bottom: '100%', marginBottom: 10, flexDirection: 'row', alignItems: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: '100%',
    paddingLeft: 14,
    paddingRight: 4,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  alone: { paddingLeft: 4 },
  what: { flexShrink: 1, fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  button: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.board },
  pressed: { opacity: 0.7 },
  busy: { opacity: 0.5 },
  label: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
}));
