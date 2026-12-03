/**
 * "Carry on where you left off", at the top of the Songs tab (owner's request, 21 November 2026: in front, not
 * only inside the Scan page): scans still being checked, kept on the phone (src/scan/saved.web.ts), and a song
 * started with Write it and not saved yet (src/lib/new-song.ts), and the sheets brought in at once still to check or
 * read (src/app/bring-in.tsx). Each opens where it was left. Nothing shows when there's nothing unfinished.
 *
 * A scan or a song being written can be deleted from here (the owner, 3 December 2026: "I want to delete these two
 * compositions"): its × asks first, in its row, as it can't be brought back.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { keptSongs, type ManySong } from '@/import/many';
import { clearNewSong, hasMusic, newSong, type NewSong } from '@/lib/new-song';
import { forgetScan, listScans, type SavedScan } from '@/scan/saved';
import { ago, scanProgress, scanTitle } from '@/scan/unfinished';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { CloseIcon, FileIcon, PencilIcon, ScanLineIcon } from './icons';
import { Button, Kicker } from './ui';

type Scan = SavedScan<{ checked?: boolean; skipped?: boolean }>;

export function CarryOn() {
  const styles = useStyles();
  const colors = useColors();
  const [scans, setScans] = useState<Scan[]>([]);
  const [draft, setDraft] = useState<NewSong | null>(null);
  const [many, setMany] = useState<ManySong[]>([]);
  // The row asked about deleting (a scan's id, or "writing"), and deleting it.
  const [asking, setAsking] = useState<string | null>(null);
  const remove = async (key: string) => {
    setAsking(null);
    if (key === 'writing') {
      clearNewSong();
      setDraft(null);
    } else {
      await forgetScan(key);
      setScans((all) => all.filter((x) => x.id !== key));
    }
  };
  /** A row's own buttons: its way on, and × to delete it; asked about, Delete and Keep. */
  const actions = (key: string, title: string, carry: ReactNode) =>
    asking === key ? (
      <View style={styles.actions}>
        <Button small kind="danger" label="Delete" accessibilityLabel={`Delete ${title} for good`} onPress={() => void remove(key)} />
        <Button small kind="ghost" label="Keep" onPress={() => setAsking(null)} />
      </View>
    ) : (
      <View style={styles.actions}>
        {carry}
        <Pressable onPress={() => setAsking(key)} accessibilityRole="button" accessibilityLabel={`Delete ${title}`} hitSlop={8} style={styles.delete}>
          <CloseIcon color={colors.muted} size={14} />
        </Pressable>
      </View>
    );
  // Looked at afresh each time the tab comes back into view (a scan saved or finished meanwhile). Scans read in Many
  // sheets at once are on that list, a row here for all of them.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      void listScans<{ checked?: boolean; skipped?: boolean }>().then((s) => live && setScans(s.filter((x) => !x.importId)));
      void keptSongs().then((m) => live && setMany(m.filter((x) => x.status !== 'saved')));
      setDraft(newSong());
      return () => {
        live = false;
      };
    }, []),
  );
  const writing = draft && (draft.title.trim() || hasMusic(draft.solfa)) ? draft : null;
  if (!scans.length && !writing && !many.length) return null;
  const toCheck = many.filter((x) => x.status === 'ready').length;
  const toRead = many.filter((x) => x.status === 'waiting' || x.status === 'reading').length;
  return (
    <View style={styles.box}>
      <Kicker>Carry on where you left off</Kicker>
      {many.length ? (
        <View style={styles.row}>
          <View style={styles.icon}>
            <FileIcon color={colors.ink} size={20} />
          </View>
          <View style={styles.text}>
            <Text style={styles.title} numberOfLines={1}>
              Many sheets at once
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {[toCheck && `${toCheck} to check`, toRead && `${toRead} to read`].filter(Boolean).join(' · ') || `${many.length} couldn’t be read`}
            </Text>
          </View>
          <Button small label="Open" accessibilityLabel="Open Many sheets at once" onPress={() => router.push('/bring-in')} />
        </View>
      ) : null}
      {scans.map((s) => (
        <View key={s.id} style={styles.row}>
          <View style={styles.icon}>
            <ScanLineIcon color={colors.ink} size={20} />
          </View>
          <View style={styles.text}>
            <Text style={styles.title} numberOfLines={1}>
              {scanTitle(s)}
            </Text>
            <Text style={[styles.sub, asking === s.id && styles.warn]} numberOfLines={2}>
              {asking === s.id ? 'Delete it for good? This can’t be undone.' : `${s.phase === 'finish' ? 'Checked, ready to save' : scanProgress(s)} · ${ago(s.savedAt)}`}
            </Text>
          </View>
          {actions(
            s.id,
            scanTitle(s),
            <Button
              small
              label={s.phase === 'finish' ? 'Save it' : 'Carry on'}
              accessibilityLabel={`Carry on with ${scanTitle(s)}`}
              onPress={() => router.push({ pathname: '/scan', params: { resume: s.id } })}
            />,
          )}
        </View>
      ))}
      {writing ? (
        <View style={styles.row}>
          <View style={styles.icon}>
            <PencilIcon color={colors.ink} size={20} />
          </View>
          <View style={styles.text}>
            <Text style={styles.title} numberOfLines={1}>
              {writing.title.trim() || 'A song you started'}
            </Text>
            <Text style={[styles.sub, asking === 'writing' && styles.warn]} numberOfLines={2}>
              {asking === 'writing' ? 'Delete it for good? This can’t be undone.' : hasMusic(writing.solfa) ? 'Being written, not saved yet' : 'Started, no music yet'}
            </Text>
          </View>
          {actions(
            'writing',
            writing.title.trim() || 'the song you started',
            <Button
              small
              label="Carry on"
              accessibilityLabel={`Carry on writing ${writing.title.trim() || 'the song you started'}`}
              onPress={() => router.push(hasMusic(writing.solfa) ? { pathname: '/song-editor', params: { from: 'write' } } : '/write')}
            />,
          )}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  box: { backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.line, paddingTop: 14, paddingHorizontal: 14, paddingBottom: 4, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line, marginTop: 6 },
  icon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.board, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  sub: { fontFamily: fonts.body, fontSize: 13, color: colors.muted, marginTop: 1 },
  warn: { color: colors.danger },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  delete: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.board, alignItems: 'center', justifyContent: 'center' },
}));
