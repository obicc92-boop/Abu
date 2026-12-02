/**
 * Many sheets at once (the owner, 2 December 2026: "This program should be able to access phone memory, WhatsApp
 * groups, WhatsApp chats, memory cards, drives and Google drives… extract music sheet files/folders and then
 * transcribe them… it will be tedious and discouraging to upload one-by-one"). A web page can't look through a phone
 * by itself, and no app can read WhatsApp's chats, so the person brings the sheets in, all at once:
 *
 * - **a folder**, with its folders inside (Chrome on Android since version 143, and computers): the phone's own
 *   storage, a memory card, a flash drive, WhatsApp's own folder of documents;
 * - **many files**, picked together, from the phone or Google Drive (Android's picker shows Drive);
 * - **a zip**: a WhatsApp chat exported with its media, a Google Drive folder downloaded (Drive zips it);
 * - **shared to SolfaScores** from WhatsApp, Drive or the Files app (Android, with SolfaScores installed: the
 *   manifest's share_target, public/share-sw.js).
 *
 * The files are sorted into songs (src/import/sort.ts), kept on the phone, and read one after another as Scan a sheet
 * reads one (src/import/many.ts); the person checks each, line by line, then saves it, and comes back here for the
 * next. Nothing goes on the site before they save it.
 */
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View } from 'react-native';

import { Body, Button, Card, Chip, ErrorText, Kicker, Page, TopBar } from '@/components/ui';
import { CheckIcon, FileIcon, PictureIcon, ScanLineIcon } from '@/components/icons';
import { addFiles, clearSaved, joinWithAbove, loadMany, markFailed, readAll, readWithoutAi, removeSong, separatePages, setPartsWanted, setWritten, songFiles, tryAgain, useMany, type Added, type Brought, type ManySong, type ManyState } from '@/import/many';
import { setPastedSolfa } from '@/lib/paste-draft';
import { musicXmlToSolfa } from '@/musicxml';
import { scanningHere } from '@/scan/pages';
import type { Stage, Written } from '@/scan/read-sheet';
import { useSession } from '@/state/session';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

const WRITTEN_CHOICES: { w: Written; label: string }[] = [
  { w: 'hand', label: 'Handwritten' },
  { w: 'typed', label: 'Typed' },
  { w: 'staff', label: 'Staff notation' },
];
const PART_CHOICES: { n: number; label: string }[] = [
  { n: 4, label: '4 · SATB' },
  { n: 3, label: '3' },
  { n: 2, label: '2' },
  { n: 1, label: '1' },
  { n: 0, label: 'Not sure' },
];
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.mxl,.musicxml,.xml,.zip,application/pdf,image/*,application/zip';
/** The cache the service worker puts files shared to SolfaScores in (public/share-sw.js). */
const SHARED_CACHE = 'abu-shared';

/** Whether this browser can choose a whole folder (not iPhones and iPads, whose Safari can't). */
const folders = (): boolean =>
  Platform.OS === 'web' && typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input') && !/iPhone|iPad|iPod/.test(navigator.userAgent);

/** Opens the browser's own picker: many files, or a folder and everything in it. */
function pick(folder: boolean): Promise<Brought[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    if (folder) input.webkitdirectory = true;
    else input.accept = ACCEPT;
    input.onchange = () => {
      const files = Array.from(input.files ?? []);
      resolve(files.map((f) => ({ file: f, name: f.name, path: f.webkitRelativePath || f.name, type: f.type })));
    };
    input.click();
  });
}

/** Files shared to SolfaScores (Android's share sheet), as the service worker kept them, taken once. */
async function takeShared(): Promise<Brought[]> {
  if (typeof caches === 'undefined') return [];
  const cache = await caches.open(SHARED_CACHE);
  const out: Brought[] = [];
  for (const req of await cache.keys()) {
    const res = await cache.match(req);
    if (res) {
      const file = await res.blob();
      const name = decodeURIComponent(res.headers.get('x-name') ?? 'Shared file');
      out.push({ file, name, path: name, type: file.type });
    }
    await cache.delete(req);
  }
  return out;
}

export default function BringInScreen() {
  const { status } = useSession();
  if (status === 'signedOut') return <Redirect href={{ pathname: '/auth', params: { mode: 'sign-in' } }} />;
  if (!scanningHere) {
    return (
      <Page>
        <TopBar back title="Many sheets at once" />
        <Card>
          <Body>This works in the web app for now. Open solfascores.com in your phone’s browser to bring in many sheets at once.</Body>
        </Card>
      </Page>
    );
  }
  return <BringIn />;
}

/** "3 not sheets (a chat's text, a voice note…), 2 copies of another file": what was left out, counted by why. */
function leftOut(left: Added['left']): string {
  const by = new Map<string, number>();
  for (const l of left) by.set(l.why, (by.get(l.why) ?? 0) + 1);
  return [...by].map(([why, n]) => `${n} ${why}`).join(' · ');
}

function BringIn() {
  const styles = useStyles();
  const colors = useColors();
  const many = useMany();
  const { shared, saved } = useLocalSearchParams<{ shared?: string; saved?: string }>();
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<Added | null>(null);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [canFolder] = useState(folders);

  // The list as kept on the phone, and reading what's waiting (after a day's allowance ran out, say).
  useEffect(() => {
    void loadMany().then(readAll);
  }, []);

  const add = async (files: Brought[]) => {
    if (!files.length) return;
    setError(null);
    setReport(null);
    setAdding(true);
    try {
      setReport(await addFiles(files, null));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAdding(false);
    }
  };

  // Shared to SolfaScores from another app: the files the service worker kept, added once.
  const took = useRef<string | null>(null);
  useEffect(() => {
    if (!shared || shared === 'lost' || took.current === shared) return;
    took.current = shared;
    void takeShared().then(add);
  }, [shared]);
  // (Shared before SolfaScores had been opened on this phone, with nothing to keep the files: abu-api's fallback.)
  const lost = shared === 'lost' ? 'The files shared didn’t arrive. Open SolfaScores once, then share them again.' : null;

  const songs = [...many.songs].sort((a, b) => a.order - b.order);
  const waiting = songs.filter((s) => s.status === 'waiting');
  const unsaid = waiting.filter((s) => !s.written && s.kind !== 'musicxml');
  const ready = songs.filter((s) => s.status === 'ready');
  const nextReady = ready[0];

  const check = async (song: ManySong) => {
    if (song.kind !== 'musicxml') {
      if (song.scanId) router.push({ pathname: '/scan', params: { resume: song.scanId } });
      return;
    }
    // A MusicXML file holds every note already: straight into the song editor, its PDF as the original sheet.
    try {
      const [xml, pdf] = await songFiles(song);
      const out = musicXmlToSolfa(new Uint8Array(await xml.arrayBuffer()));
      const sheet = pdf && song.files[1] ? { name: song.files[1].name, type: 'application/pdf', size: pdf.size, uri: URL.createObjectURL(pdf), file: pdf } : null;
      setPastedSolfa(out.text, out.accompaniment, { importId: song.id, sheet });
      router.push({ pathname: '/song-editor', params: { from: 'musicxml' } });
    } catch (e) {
      await markFailed(song.id, (e as Error).message || 'That MusicXML file couldn’t be read.');
    }
  };

  const choose = (folder: boolean) => void pick(folder).then(add);
  const chooseButtons = (
    <View style={styles.buttons}>
      {canFolder ? <Button label="Choose a folder" onPress={() => choose(true)} busy={adding} /> : null}
      <Button label={canFolder ? 'Choose files' : 'Choose the files'} kind={canFolder ? 'ghost' : 'primary'} onPress={() => choose(false)} busy={adding && !canFolder} />
    </View>
  );

  return (
    <Page>
      <TopBar back title="Many sheets at once" />
      {saved ? (
        <Card tone="sand">
          <View style={styles.savedRow}>
            <CheckIcon color={colors.ok} />
            <Text style={[styles.rowTitle, { flex: 1 }]} numberOfLines={2}>
              Saved “{saved}”.
            </Text>
          </View>
          {nextReady ? <Button small label={`Check the next: ${nextReady.title}`} onPress={() => void check(nextReady)} /> : null}
        </Card>
      ) : null}
      {!songs.length ? (
        <>
          <Card style={styles.hero}>
            <FileIcon color={colors.link} size={30} />
            <Text style={styles.heroTitle}>Bring in all your sheets at once</Text>
            <Text style={[styles.small, { textAlign: 'center' }]}>PDFs, photos, MusicXML files and zips: from this phone, a memory card, WhatsApp or Google Drive.</Text>
            <View style={styles.steps}>
              {['Choose a folder, or many files at once', 'SolfaScores reads them one after another', 'You check each song, then save it'].map((s, i) => (
                <View key={s} style={styles.step}>
                  <View style={styles.stepNo}>
                    <Text style={styles.stepNoText}>{i + 1}</Text>
                  </View>
                  <Text style={styles.stepText}>{s}</Text>
                </View>
              ))}
            </View>
          </Card>
          {chooseButtons}
          {error || lost ? <ErrorText message={(error || lost)!} /> : null}
          <Where folder={canFolder} />
        </>
      ) : (
        <>
          <Progress many={many} songs={songs} />
          {unsaid.length ? (
            <Card>
              <Kicker>How are these sheets written?</Kicker>
              <View style={styles.wrap}>
                {WRITTEN_CHOICES.map((c) => (
                  <Chip key={c.w} label={c.label} on={false} onPress={() => void setWritten(c.w, unsaid.map((s) => s.id))} />
                ))}
              </View>
              <Text style={styles.small}>
                {unsaid.length === 1 ? 'Choose, and it’s read.' : `For all ${unsaid.length}, and they’re read one after another.`} A song’s own can be changed below.
              </Text>
            </Card>
          ) : null}
          {waiting.some((s) => s.kind === 'photos' || s.written === 'hand') ? (
            <Card>
              <Kicker>Voice parts in each line</Kicker>
              <View style={styles.wrap}>
                {PART_CHOICES.map((c) => (
                  <Chip key={c.n} label={c.label} on={many.partsWanted === c.n} onPress={() => setPartsWanted(c.n)} />
                ))}
              </View>
              <Text style={styles.small}>For photos and scans still to be read. A typed PDF is read from its own text.</Text>
            </Card>
          ) : null}
          {report ? (
            <Card tone="sand">
              <Text style={styles.rowTitle}>
                {report.added ? `Added ${report.added} song${report.added === 1 ? '' : 's'}.` : 'No sheets were found in what you chose.'}
              </Text>
              {report.left.length ? <Text style={styles.small}>Left out: {leftOut(report.left)}.</Text> : null}
              {report.over ? <Text style={styles.small}>{`Up to 300 songs can wait at once, so ${report.over} more weren’t added. Save some, then add the rest.`}</Text> : null}
            </Card>
          ) : null}
          {error ? <ErrorText message={error} /> : null}
          <Card>
            <Kicker>
              {songs.length} song{songs.length === 1 ? '' : 's'}
            </Kicker>
            {songs.map((s, i) => (
              <Row
                key={s.id}
                song={s}
                above={songs[i - 1]}
                reading={many.reading?.id === s.id ? many.reading : null}
                open={open === s.id}
                onToggle={() => setOpen(open === s.id ? null : s.id)}
                onCheck={() => void check(s)}
              />
            ))}
          </Card>
          <Kicker>Add more</Kicker>
          {chooseButtons}
          {songs.some((s) => s.status === 'saved') ? <Button kind="ghost" label="Take the saved ones off the list" onPress={() => void clearSaved()} /> : null}
          <Where folder={canFolder} />
        </>
      )}
    </Page>
  );
}

const STAGE_WORDS: Record<Stage, string> = { finding: 'Finding the lines', reading: 'Reading', checking: 'Checking' };

/** How far it's got: saved, to check, to read; what's being read; and a stop for today's allowance. */
function Progress({ many, songs }: { many: ManyState; songs: ManySong[] }) {
  const styles = useStyles();
  const colors = useColors();
  const count = (st: ManySong['status']) => songs.filter((s) => s.status === st).length;
  const saved = count('saved');
  const ready = count('ready');
  const failed = count('failed');
  const toRead = count('waiting') + count('reading');
  const share = (saved + ready + failed) / Math.max(1, songs.length);
  const now = many.reading ? songs.find((s) => s.id === many.reading?.id) : null;
  return (
    <Card>
      <Text style={styles.rowTitle}>
        {[saved && `${saved} saved`, ready && `${ready} to check`, toRead && `${toRead} to read`, failed && `${failed} couldn’t be read`].filter(Boolean).join(' · ') || 'Nothing to read'}
      </Text>
      <View style={styles.bar}>
        <View style={[styles.barFill, { width: `${Math.max(3, Math.round(share * 100))}%` }]} />
      </View>
      {now && many.reading ? (
        <View style={styles.savedRow}>
          <ActivityIndicator size="small" color={colors.link} />
          <Text style={[styles.small, { flex: 1 }]} numberOfLines={2}>
            {STAGE_WORDS[many.reading.stage]} “{now.title}”{many.reading.of > 1 ? `: ${many.reading.n} of ${many.reading.of}` : '…'}
          </Text>
        </View>
      ) : null}
      {many.paused && toRead ? (
        <View style={styles.paused}>
          <Text style={styles.rowTitle}>{many.paused}</Text>
          <Text style={styles.small}>
            {`${toRead === 1 ? 'The one still to read is' : `The ${toRead} still to read are`} kept on this phone and read when you open this page tomorrow. Or read ${toRead === 1 ? 'it' : 'them'} now with SolfaScores alone: typed PDFs read well; handwritten sheets need more checking.`}
          </Text>
          <Button small kind="ghost" label={toRead === 1 ? 'Read it now without AI' : 'Read them now without AI'} onPress={readWithoutAi} />
        </View>
      ) : many.reading ? (
        <Text style={styles.small}>Keep SolfaScores open while it reads. You can check the songs that are ready meanwhile.</Text>
      ) : null}
    </Card>
  );
}

const KIND_WORDS = (s: ManySong) =>
  s.kind === 'musicxml' ? (s.files.length > 1 ? 'MusicXML, with its PDF' : 'MusicXML') : s.kind === 'pdf' ? 'PDF' : s.files.length > 1 ? `${s.files.length} photos` : 'Photo';
const WRITTEN_WORDS: Record<Written, string> = { hand: 'handwritten', typed: 'typed', staff: 'staff notation' };

/** A song on the list: what it is, how far it's got, and (opened) how it's written, its pages, and taking it off. */
function Row(props: { song: ManySong; above?: ManySong; reading: ManyState['reading']; open: boolean; onToggle(): void; onCheck(): void }) {
  const styles = useStyles();
  const colors = useColors();
  const { song: s, above, reading } = props;
  const [asking, setAsking] = useState(false);
  const status =
    s.status === 'waiting'
      ? s.written || s.kind === 'musicxml'
        ? 'Waiting to be read'
        : 'Say how it’s written'
      : s.status === 'reading'
        ? reading
          ? `${STAGE_WORDS[reading.stage]}${reading.of > 1 ? ` ${reading.n} of ${reading.of}` : '…'}`
          : 'Reading…'
        : s.status === 'ready'
          ? s.kind === 'musicxml'
            ? 'Ready to check and save'
            : `${s.lines ?? 0} line${s.lines === 1 ? '' : 's'} read, to check`
          : s.status === 'saved'
            ? 'Saved'
            : s.error || 'Couldn’t be read';
  const changing = s.status === 'waiting' || s.status === 'failed';
  const Icon = s.kind === 'photos' ? PictureIcon : s.kind === 'musicxml' ? ScanLineIcon : FileIcon;
  return (
    <View style={styles.row}>
      <Pressable onPress={props.onToggle} accessibilityRole="button" accessibilityLabel={`${s.title}: ${status}`} style={styles.rowMain}>
        <View style={styles.icon}>{s.status === 'saved' ? <CheckIcon color={colors.ok} size={18} /> : <Icon color={colors.ink} size={18} />}</View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {s.title}
          </Text>
          <Text style={[styles.small, s.status === 'failed' && { color: colors.danger }]} numberOfLines={2}>
            {KIND_WORDS(s)}
            {s.written && s.kind !== 'musicxml' ? `, ${WRITTEN_WORDS[s.written]}` : ''} · {status}
          </Text>
        </View>
        {s.status === 'ready' ? (
          <Button small label="Check" onPress={props.onCheck} accessibilityLabel={`Check ${s.title}`} />
        ) : s.status === 'saved' && s.songId ? (
          <Button small kind="ghost" label="Open" onPress={() => router.push({ pathname: '/song/[id]', params: { id: s.songId! } })} />
        ) : s.status === 'reading' ? (
          <ActivityIndicator size="small" color={colors.link} />
        ) : null}
      </Pressable>
      {props.open && s.status !== 'saved' && s.status !== 'reading' ? (
        <View style={styles.more}>
          {changing && s.kind !== 'musicxml' ? (
            <View style={styles.wrap}>
              {WRITTEN_CHOICES.map((c) => (
                <Chip key={c.w} label={c.label} on={s.written === c.w} onPress={() => void setWritten(c.w, [s.id])} />
              ))}
            </View>
          ) : null}
          {s.status === 'failed' && s.written ? <Button small kind="ghost" label="Try again" onPress={() => void tryAgain(s.id)} /> : null}
          {s.kind === 'photos' && above?.kind === 'photos' && above.status !== 'saved' && above.status !== 'reading' ? (
            <Button small kind="ghost" label="A page of the song above" onPress={() => void joinWithAbove(s.id)} />
          ) : null}
          {s.kind === 'photos' && s.files.length > 1 ? <Button small kind="ghost" label="A song for each photo" onPress={() => void separatePages(s.id)} /> : null}
          {asking ? (
            <View style={styles.savedRow}>
              <Text style={[styles.small, { flex: 1 }]}>{s.status === 'ready' ? 'Take it off the list? Its reading and any checking go too.' : 'Take it off the list?'}</Text>
              <Button small kind="ghost" label="Keep" onPress={() => setAsking(false)} />
              <Button small kind="danger" label="Take off" onPress={() => void removeSong(s.id)} />
            </View>
          ) : (
            <Button small kind="ghost" label="Take it off the list" onPress={() => setAsking(true)} />
          )}
        </View>
      ) : null}
    </View>
  );
}

/** Where sheets are, and how to bring them in from each: in a phone's own words. */
function Where({ folder }: { folder: boolean }) {
  const styles = useStyles();
  const places: { title: string; how: string[] }[] = [
    {
      title: 'From WhatsApp',
      how: [
        'On Android, with SolfaScores installed: in the chat, press and hold the sheets to pick them, tap Share, then SolfaScores.',
        'A whole chat or group: open it, ⋮ › More › Export chat › Include media, and save the zip, or share it to SolfaScores. Choose the zip here.',
        ...(folder ? ['Or choose the folder WhatsApp keeps documents in: Android › media › com.whatsapp › WhatsApp › Media › WhatsApp Documents.'] : []),
        'SolfaScores can’t open WhatsApp by itself: no app can read your chats.',
      ],
    },
    {
      title: 'From Google Drive',
      how: [
        'Choose files, then Drive in the menu, and pick as many as you like.',
        'A whole Drive folder: download it in Drive (it comes as a zip), then choose the zip here.',
      ],
    },
    {
      title: 'From this phone, a memory card or a flash drive',
      how: [
        folder ? 'Choose a folder, then the card or drive, and the folder your sheets are in. Folders inside it come too.' : 'Choose the files, then pick as many as you like: on an iPhone, from Files.',
      ],
    },
  ];
  return (
    <Card>
      <Kicker>Where are your sheets?</Kicker>
      {places.map((p) => (
        <View key={p.title} style={styles.place}>
          <Text style={styles.rowTitle}>{p.title}</Text>
          {p.how.map((h) => (
            <Text key={h} style={styles.small}>
              {h}
            </Text>
          ))}
        </View>
      ))}
      <Text style={[styles.small, { marginTop: 6 }]}>
        SolfaScores sees only the files you choose. Voice notes, videos and a chat’s text are left out, and nothing goes on the site until you check a song and save it.
      </Text>
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  // As Scan a sheet's.
  hero: { alignItems: 'center', paddingVertical: 24, gap: 12 },
  heroTitle: { fontFamily: fonts.heavy, fontSize: 19, color: colors.ink, textAlign: 'center' },
  steps: { gap: 8, alignSelf: 'stretch', paddingHorizontal: 8 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepNo: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accentTint, alignItems: 'center', justifyContent: 'center' },
  stepNoText: { fontFamily: fonts.heavy, fontSize: 13, color: colors.accent },
  stepText: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink, flex: 1 },
  buttons: { gap: 10 },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6 },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.board, overflow: 'hidden', marginVertical: 10 },
  barFill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  paused: { gap: 6, marginTop: 4, padding: 12, borderRadius: 12, backgroundColor: colors.warnTint, borderWidth: 1, borderColor: colors.warnLine },
  row: { borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 10 },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  icon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.board, alignItems: 'center', justifyContent: 'center' },
  more: { gap: 8, marginTop: 10, marginLeft: 48 },
  place: { gap: 4, marginTop: 10 },
}));
