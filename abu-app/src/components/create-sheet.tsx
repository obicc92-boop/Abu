/**
 * The "+" in the middle of the tab bar (the owner's wish, 30 November 2026: "the plus button to add song… at the
 * center of the nav bar"), as a Create sheet useful to everyone, as Suno's Create is: the four ways to add a song
 * (Write it, Scan a sheet on the web, Paste sol-fa, From the library); in a choir, Sing your part and New message;
 * for its leaders, Plan and Post a notice (in your own space, New setlist). Each shows only to whoever can do it.
 * Signed out: From the library, and Sign in.
 */
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Platform, ScrollView, Text, useWindowDimensions } from 'react-native';

import { kindNoun } from '@/lib/group-types';
import { openLibrary } from '@/lib/open-library';
import { useSession } from '@/state/session';
import { makeStyles, useColors, usePartInk, useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { BottomSheet, CLOSE_MS, SheetRow } from './bottom-sheet';
import { SingSheet } from './chat/sing-sheet';
import { CalendarIcon, ChatIcon, ClipboardIcon, PencilIcon, PeopleIcon, PersonIcon, ScanLineIcon, SearchIcon } from './icons';

interface Action {
  title: string;
  sub: string;
  icon: ReactNode;
  wash: string;
  go: () => void;
}

/** "Mass" keeps its capital; "Service" and "Performance" don't, mid-sentence. */
const planNoun = (noun: string) => (noun === 'Mass' ? noun : noun.toLowerCase());

export function CreateSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const ink = usePartInk();
  const dark = useTheme().scheme === 'dark';
  const { height } = useWindowDimensions();
  const s = useSession();
  const [singing, setSinging] = useState(false);
  const wash = (c: string) => `${c}${dark ? '38' : '1F'}`;
  const signedIn = s.status === 'signedIn';
  const choir = signedIn && s.group && s.group.type !== 'personal' && s.group.status === 'active' ? s.group : null;
  const personal = signedIn && s.group?.type === 'personal' ? s.group : null;
  const leads = choir?.role === 'leader' || personal?.role === 'leader';

  const library: Action = {
    title: 'From the library',
    sub: 'Songs other choirs have shared',
    icon: <SearchIcon size={24} color={colors.ink} />,
    wash: `${colors.ink}${dark ? '1A' : '12'}`,
    go: () => openLibrary({ focus: true }),
  };
  const song: Action[] = signedIn
    ? [
        { title: 'Write it', sub: 'Part by part, with the sol-fa keys', icon: <PencilIcon color={ink('A')} />, wash: wash(colors.gold), go: () => router.push('/write') },
        ...(Platform.OS === 'web'
          ? [{ title: 'Scan a sheet', sub: 'Sol-fa or staff notation: a PDF, photos or MusicXML', icon: <ScanLineIcon color={ink('T')} />, wash: wash(ink('T')), go: () => router.push('/scan') }]
          : []),
        { title: 'Paste sol-fa', sub: 'Text you already have, from a chat or a document', icon: <ClipboardIcon color={ink('B')} />, wash: wash(ink('B')), go: () => router.push('/paste') },
        library,
      ]
    : [library, { title: 'Sign in', sub: 'To add songs and talk with your choir', icon: <PersonIcon color={colors.ink} />, wash: wash(colors.primary), go: () => router.push('/welcome') }];
  const together: Action[] = choir
    ? [
        { title: 'Sing your part', sub: 'Record it for your leader and part to hear', icon: <Text style={styles.emoji}>🎶</Text>, wash: wash(ink('S')), go: () => setTimeout(() => setSinging(true), CLOSE_MS) },
        { title: 'New message', sub: `To someone in ${choir.name}`, icon: <ChatIcon color={colors.primary} />, wash: wash(colors.primary), go: () => router.push({ pathname: '/chats', params: { write: '1' } }) },
      ]
    : [];
  const leading: Action[] = leads
    ? choir
      ? [
          { title: `Plan a ${planNoun(kindNoun(choir.type, 'service'))} or rehearsal`, sub: 'With its song order', icon: <CalendarIcon color={colors.ink} />, wash: wash(colors.gold), go: () => router.push('/event-editor') },
          { title: 'Post a notice', sub: 'To everyone, or one part', icon: <PeopleIcon color={colors.ink} />, wash: wash(ink('T')), go: () => router.push('/group') },
        ]
      : [{ title: 'New setlist', sub: 'For a wedding, concert or service', icon: <CalendarIcon color={colors.ink} />, wash: wash(colors.gold), go: () => router.push('/event-editor') }]
    : [];

  let i = 0;
  const rows = (list: Action[]) =>
    list.map((a) => (
      <SheetRow
        key={a.title}
        index={i++}
        icon={a.icon}
        wash={a.wash}
        title={a.title}
        sub={a.sub}
        onPress={() => {
          onClose();
          a.go();
        }}
      />
    ));

  return (
    <>
      <BottomSheet open={open} onClose={onClose} title="Create" subtitle="Add a song, sing your part, or reach your choir.">
        <ScrollView style={{ maxHeight: height * 0.66 }} contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          <Text style={styles.kicker}>Add a song</Text>
          {rows(song)}
          {together.length ? <Text style={styles.kicker}>With your choir</Text> : null}
          {rows(together)}
          {leading.length ? <Text style={styles.kicker}>{choir ? 'As a leader' : 'Your setlists'}</Text> : null}
          {rows(leading)}
        </ScrollView>
      </BottomSheet>
      {choir ? (
        <SingSheet
          open={singing}
          onClose={() => setSinging(false)}
          groupId={choir.id}
          myPart={choir.part}
          onSent={(chatId) => router.push({ pathname: '/chat/[id]', params: { id: chatId } })}
        />
      ) : null}
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  list: { gap: 10, paddingBottom: 6 },
  kicker: { fontFamily: fonts.heavy, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.muted, paddingHorizontal: 4, marginTop: 4 },
  emoji: { fontSize: 22 },
}));
