/**
 * Reading a sheet into lines of sol-fa, as Scan a sheet does it (src/app/scan.tsx, where this was until 2 December
 * 2026): moved here so that many sheets can be read one after another too (Many sheets at once, src/app/bring-in.tsx;
 * the owner, 2 December 2026: composers uploading "one-by-one… will be tedious and discouraging"). The app first, AI
 * as the last resort, exactly as before:
 *
 * - a typed PDF is read from its own text (free, instant, exact);
 * - on photos and scans, the lines are found by where the ink is and read by SolfaScores' own model in the browser,
 *   Claude grouping each photo page's rows, Cloudflare's reader the rows of words;
 * - a line that fails SolfaScores' checker goes to an AI (`lineReader`'s `readOne`), and an answer is kept only if
 *   it passes and keeps every part;
 * - staff notation is read by SolfaScores' staff reader and written in sol-fa.
 *
 * Nothing is saved here: the person checks every line on Check the reading before a song is saved.
 */
import { api, ApiError, type ScanLayoutLine, type ScanLineReading } from '@/api/client';
import { readStaffPages } from '@/staff';
import { parseKey, parseSolfa, parseTime } from '@/solfa';

import { withAiMarks, withWordsAndMarks } from './ai-marks';
import { timeFor } from './join';
import { linesFromLayout } from './layout';
import { bestFree, changedShare, joinLine, keepsParts, namesNotWords, sectionInWords, splitLine, withBarsInStep, withWords, wordsOf, wordsPreferring, type LineWords } from './line-text';
import { findLinesOwn, numberedPage, readLineOwn, type PageLayout } from './own-reader';
import { cutLine, cutPieces, loadPages, MAX_PAGES, pageForFinding } from './pages';
import { readTypedSheet, type PageText } from './pdf-text';
import { staffSong } from './staff-song';
import type { Box, FoundLine } from './types';

/** Doh names the server accepts, by semitone. */
export const KEY_PARAM = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const READING_AT_ONCE = 3;
/** How a sheet is written, as the person says: sol-fa by hand or typed, or staff notation (notes on five lines). */
export type Written = 'hand' | 'typed' | 'staff';
/** On this phone: "off" when the person doesn't want an AI to read every line's marks and slurs. */
export const MARKS_KEY = 'abu.scanMarks';
const BLANK_PAGE: PageText = { width: 1, height: 1, chars: [], segs: [], across: [], music: 0, pictured: 1 };

/** The AI readers the Worker has, in the order they're tried. */
export interface Readers {
  cloudflare: boolean;
  anthropic: boolean;
}
export const NO_AI: Readers = { cloudflare: false, anthropic: false };

/** Where a reading is: finding the lines, reading them, then checking them (with AI where they fail). */
export type Stage = 'finding' | 'reading' | 'checking';

export interface Line {
  id: string;
  /** The page it's on, counting from 1 (and from 0 in `pageIndex`). */
  page: number;
  pageIndex: number;
  parts: string[];
  /** Rows of words in the line, for finding its rows. */
  words: number;
  /** Where its rows of words are on the page (photos and scans), to read them. */
  wordRows: FoundLine['wordRows'];
  /** Its words, kept in place under their parts whoever reads the notes. */
  wordTexts: LineWords[];
  blob: Blob;
  url: string;
  canvas: unknown;
  width: number;
  height: number;
  /** What the app read itself: from the PDF's text, or with SolfaScores' own model. */
  draft: string;
  /** From a PDF's text: the same with the parts' bar lines lined up by where they're printed, tried if `draft` fails. */
  lined?: string;
  /** Who read it: the PDF's text, SolfaScores' own reader, its staff reader, or an AI that corrected it. */
  via?: 'text' | 'own' | 'staff' | 'cloudflare' | 'haiku' | 'strong';
  /** On a sheet the person said is handwritten. */
  handwritten: boolean;
  status: 'waiting' | 'reading' | 'read' | 'failed';
  text: string;
  doubts: { part: string; bar: number }[];
  error?: string;
  checked: boolean;
  skipped: boolean;
  /**
   * A new key from the start of this line ("E♭"): printed above it (a typed PDF), written with it (as the AI
   * read), or set by the person. Bridge notes in its rows change key where they are.
   */
  key?: string;
  /**
   * The section starting at this line ("Chorus", "Verse 2"; owner's request, 21 November 2026): printed above it or
   * before its first row, as a reader found it, or set by the person; saved as `[Chorus]` above it. Null when the
   * person took one a reader found off.
   */
  section?: string | null;
}

/** A line as an unfinished scan keeps it: everything but its picture (kept apart) and the canvas it was read from. */
export type SavedLine = Omit<Line, 'blob' | 'url' | 'canvas'>;

export interface Heading {
  title: string;
  composer: string;
  key: string;
  time: string;
  /**
   * The tempo as printed in the heading ("Larghetto, M. 79", "Andante. M. 70"), or "": the saved song's text
   * starts with it, as `tempo: …`. (Not in scans left unfinished before it was read.)
   */
  tempo?: string;
}

/** A chosen file, with a picture of it for the tray (photos only). */

/**
 * Reads one line (`readOne`), and again when the person asks (`again`). `update` puts what's found into the line
 * where the caller keeps it; `marksStopped` is set when today's allowance ran out during a marks reading, so no more
 * are asked for this sheet.
 */
export function lineReader(env: { marksAi: boolean; marksStopped: { current: boolean }; update(id: string, patch: Partial<Line>): void }) {
  const { marksAi, marksStopped, update } = env;
  /**
   * A line's reading, with AI only as the last resort. A reading that passes SolfaScores' checker is kept as it is
   * (the AIs broke more right lines than they fixed when sent every line). One that fails, or one the
   * person asks to read again, goes to Cloudflare's reader, then Claude if the Worker has a key (Haiku
   * checks a typed sheet's line, Opus reads it from scratch). A handwritten sheet's line skips Haiku: on the
   * owner's handwritten sheet Haiku made 1 of 9 failing lines add up where Opus made all 9 (owner's call,
   * 20 November 2026). An answer is kept only if it passes and keeps every part
   * (`keepsParts`). Otherwise the line keeps
   * the app's own reading for the person to fix. Throws only when today's allowance is used up.
   */
  /**
   * A handwritten sheet's line that adds up without Opus, with Opus's copy of its words (given its notes as
   * read): Cloudflare's reader reads handwritten words poorly (owner's call, 20 November 2026). The app's words
   * stay under a part Opus gave none for, and all of them if it can't be asked.
   */
  const withOpusWords = async (line: Line, text: string, ai: Readers, passes: (t: string) => boolean): Promise<{ text: string; key?: string; section?: string }> => {
    if (!line.handwritten || !ai.anthropic) return { text };
    try {
      const notes = joinLine(splitLine(text).filter((r) => r.part));
      // With the marks and slurs too, in the same call, when they're wanted: kept only if its notes are the line's.
      const r = await api.scanLineWords(line.blob, { parts: line.parts, notes, marks: marksAi });
      // (A new key with the line, read now or before, means its bridge notes are real: never taken for a misread segno.)
      return { text: withWordsAndMarks(text, r, passes, !!(line.key || r.key)), key: r.key, section: r.section };
    } catch {
      return { text };
    }
  };
  /**
   * A typed sheet's line that reads right already, with the marks and slurs printed with it read by AI when
   * they're wanted (owner's request, 21 November 2026): Cloudflare's reader first, then Haiku if Cloudflare's is
   * off, over its day, or gives back other notes. What the line has already (a PDF's own marks and underlines)
   * stays; an answer that changed a note is ignored (`withMarksAdded`). The line as it was if neither can.
   */
  const typedMarks = async (line: Line, text: string, ai: Readers, passes: (t: string) => boolean): Promise<string> => {
    const got = await withAiMarks(text, {
      on: marksAi && !line.handwritten && !marksStopped.current,
      readers: ai,
      ask: async (by, notes) => (await api.scanMarks(line.blob, { parts: line.parts, notes, by })).text,
      passes,
      keyChange: !!line.key,
    });
    // Today's allowance is used up: no more marks readings for this sheet (the lines keep what they have).
    if (got.allowanceOut) marksStopped.current = true;
    return got.text;
  };
  /**
   * A new key a reader saw written with the line (owner's request, 20 November 2026): kept unless the line has
   * one already, or bridge notes, which say exactly where each part changes key.
   */
  const keyFrom = (line: Line, text: string, key?: string): Partial<Line> => (key && !line.key && !text.includes('=') ? { key } : {});
  /**
   * The section a reader found printed at the line's start or just above it ("Chorus", "Verse 2"; owner's report,
   * 21 November 2026: scanning didn't find "chorus, verses, refrain"): kept unless the line has one already (a
   * typed PDF's, or one the person set or took off).
   */
  const sectionFrom = (line: Line, section?: string | null): Partial<Line> => (section && line.section === undefined ? { section } : {});

  const readOne = async (line: Line, head: Heading, songTime: string, ai: Readers, again = false): Promise<string> => {
    const passes = (t: string) => splitLine(t).some((r) => r.part && r.text.trim()) && !parseSolfa(t, { time: songTime }).errors.length;
    // A section's label read as the line's words (a row that's only "CHORUS" over the first part, or "Refrain:"
    // before a row's words): the line's section, found with no AI, and not words.
    const printed = sectionInWords(line.wordTexts);
    const wordTexts = printed.words;
    let own = withWords(line.draft, wordTexts);
    // Free repairs first: bar lines every part lost put back in step; the parts' bar lines lined up as
    // printed; a column of part names read as notes, beat marks left out, parts resting through an upbeat.
    const beats = parseTime(songTime)?.pulses ?? 4;
    if (!passes(own)) own = bestFree([own, ...(line.lined ? [withWords(line.lined, wordTexts)] : [])], passes, beats);
    // Bar lines every part lost alike go back, at the same beats in every part, even when the line still
    // fails for something else (only bar lines move): the person and the AIs then start from bars in step.
    if (!passes(own)) own = withBarsInStep(own, beats) ?? own;
    // A typed sheet's line read from its picture (a photo or a scan): Opus reads it afresh even when the app's own
    // reading adds up (owner's call, 28 November 2026: on a printed hymn book, own readings that added up had still
    // dropped upbeats and last notes and changed notes; Opus read nearly every line right). Kept only if it adds up
    // and keeps every part; otherwise the app's own reading goes on as before, and Opus isn't asked again.
    let askedOpus = false;
    if (!again && !line.handwritten && line.via === 'own' && ai.anthropic) {
      askedOpus = true;
      try {
        const semitone = parseKey(head.key)?.semitone;
        const r = await api.scanLine(line.blob, { parts: line.parts, time: songTime || undefined, key: semitone === undefined ? undefined : KEY_PARAM[semitone] });
        let text = withWords(r.text, wordsPreferring(wordsOf(r.text), wordTexts));
        if (!passes(text)) text = bestFree([text], passes, beats);
        if (passes(text) && (!own.trim() || keepsParts(text, own))) {
          update(line.id, { status: 'read', text, doubts: r.doubts, checked: false, via: 'strong', ...keyFrom(line, text, r.key), ...sectionFrom(line, r.section ?? printed.section) });
          return text;
        }
      } catch {
        // Out of the day's allowance, or Opus out of reach: the app's own reading, as before.
      }
    }
    if (!again && passes(own)) {
      const { text, key, section } = line.handwritten ? await withOpusWords(line, own, ai, passes) : { text: await typedMarks(line, own, ai, passes), key: undefined, section: undefined };
      update(line.id, { status: 'read', text, checked: false, ...keyFrom(line, text, key), ...sectionFrom(line, section ?? printed.section) });
      return text;
    }
    update(line.id, { status: 'reading', error: undefined });
    const semitone = parseKey(head.key)?.semitone;
    const opts = { parts: line.parts, time: songTime || undefined, key: semitone === undefined ? undefined : KEY_PARAM[semitone] };
    const draft = (again && line.text) || own;
    const tries: [NonNullable<Line['via']>, () => Promise<ScanLineReading>][] = [];
    if (ai.cloudflare && draft.trim()) tries.push(['cloudflare', () => api.scanFix(line.blob, { ...opts, draft })]);
    if (ai.anthropic && draft.trim() && !line.handwritten) tries.push(['haiku', () => api.scanCheck(line.blob, { ...opts, draft })]);
    if (ai.anthropic && !askedOpus) tries.push(['strong', () => api.scanLine(line.blob, opts)]);
    let problem = '';
    let opusWords: LineWords[] = [];
    let opusSection: string | undefined;
    for (const [via, ask] of tries) {
      try {
        const r = await ask();
        // Opus reads handwritten words far better than Cloudflare's reader: its words are kept, and the app's only
        // under a part it gave none for (owner's call, 20 November 2026). A correction keeps the app's words.
        if (via === 'strong') {
          opusWords = wordsOf(r.text);
          opusSection = r.section;
        }
        let text = withWords(r.text, via === 'strong' ? wordsPreferring(opusWords, wordTexts) : wordTexts);
        // An answer that only lacks what the free repairs mend (a part's rest through an upbeat left out) is mended
        // as the app's own readings are: Opus read a boxed sheet's first line right but for the tenor's empty upbeat.
        if (!passes(text)) text = bestFree([text], passes, beats);
        // Kept only if it adds up and still has every part (an answer that drops or empties a part adds up too).
        // A correction (Cloudflare's or Haiku's) is kept only if it changed a fifth of the reading or less: on
        // handwriting the ones that rewrote more were mostly wrong though they added up; Opus reads it afresh.
        const corrected = via === 'cloudflare' || via === 'haiku';
        if (passes(text) && keepsParts(text, draft) && !(corrected && changedShare(text, draft) > 0.2)) {
          // (Not when the person asked again: the words may be theirs.)
          let key = r.key;
          let section = r.section;
          if (corrected && !again) ({ text, key = r.key, section = r.section } = await withOpusWords(line, text, ai, passes));
          update(line.id, { status: 'read', text, doubts: r.doubts, checked: false, via, ...keyFrom(line, text, key), ...sectionFrom(line, section ?? printed.section) });
          return text;
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 429) {
          update(line.id, { status: draft.trim() ? 'read' : 'failed', text: draft, error: e.message, ...sectionFrom(line, printed.section) });
          throw e;
        }
        problem = (e as Error).message;
      }
    }
    // Nothing better: the line keeps the app's own reading, for the person to fix, with Opus's words if it read
    // the line (its notes weren't kept, but its words, and the section it saw, are still the best read).
    const mine = again ? draft : own;
    const text = opusWords.length ? withWords(mine, wordsPreferring(opusWords, wordsOf(mine))) : mine;
    update(line.id, {
      status: text.trim() ? 'read' : 'failed',
      text,
      checked: false,
      error: text.trim() ? undefined : problem || 'This line couldn’t be read. Type it in, or leave it out.',
      ...sectionFrom(line, opusSection ?? printed.section),
    });
    return text;
  };

  return { readOne };
}

/** What a reading found: each line (its picture, what was read), the heading, the song's time, and the AI readers there were. */
export interface SheetReading {
  lines: Line[];
  heading: Heading;
  time: string;
  ai: Readers;
  /** Today's allowance ran out partway (`note` says so): the lines after keep what the app read itself. */
  stopped: boolean;
}

/**
 * Reads a sheet: one PDF, or photos of its pages (`files`). `on` hears how it goes (the lines as they're found and
 * read, the stage, how many are done, a note to show). `ai`: the AI readers to use (all the Worker has, unless given:
 * `NO_AI` reads with SolfaScores alone); `findWithAi` false: a picture SolfaScores finds no music on isn't sent to
 * Claude to find its lines. Throws, with words to show, when no music is found or the file won't open.
 */
export async function readSheet(
  files: { file: Blob; type: string }[],
  opts: { written: Written; partsWanted: number; marksAi: boolean; ai?: Readers; findWithAi?: boolean },
  on: { lines?(lines: Line[]): void; stage?(stage: Stage): void; done?(n: number, of: number): void; note?(note: string): void } = {},
): Promise<SheetReading> {
  const { written, partsWanted } = opts;
  const marksStopped = { current: false };
  const found: Line[] = [];
  const update = (id: string, patch: Partial<Line>) => {
    const i = found.findIndex((l) => l.id === id);
    if (i < 0) return;
    found[i] = { ...found[i], ...patch };
    on.lines?.([...found]);
  };
  const { readOne } = lineReader({ marksAi: opts.marksAi, marksStopped, update });
  on.stage?.('finding');
  on.done?.(0, 1);
  const ai: Readers = opts.ai ?? (await api.scanAllowance().catch(() => null))?.readers ?? NO_AI;
  const { pages, more } = await loadPages(files);
  if (more) on.note?.(`Only the first ${MAX_PAGES} pages are read at a time.`);
  let head: Heading = { title: '', composer: '', key: '', time: '', tempo: '' };
  const add = async (
    p: number,
    box: Box,
    l: { parts: string[]; words: number; wordRows?: FoundLine['wordRows']; text?: string; lined?: string; draft?: string; key?: string; section?: string; via?: Line['via'] },
  ) => {
    const cut = await cutLine(pages[p], box);
    const text = l.text ?? '';
    const wordRows = l.wordRows ?? [];
    found.push({
      id: `${p}-${found.length}`,
      page: p + 1,
      pageIndex: p,
      parts: l.parts,
      words: l.words,
      wordRows,
      wordTexts: text ? wordsOf(text) : wordRows.map((w) => ({ after: w.after, text: '' })),
      ...cut,
      // A boxed sheet's lines come read already (boxes.ts); they still go through the checker and the AIs.
      draft: text || l.draft || '',
      ...(l.lined ? { lined: l.lined } : {}),
      via: l.via ?? (text ? 'text' : 'own'),
      handwritten: written === 'hand',
      status: text ? 'read' : 'waiting',
      text,
      doubts: [],
      checked: false,
      skipped: false,
      ...(l.key ? { key: l.key } : {}),
      ...(l.section ? { section: l.section } : {}),
    });
  };

  // Staff notation (owner's request, 22 November 2026): read on the phone by SolfaScores' staff reader (src/staff),
  // then written in sol-fa as a MusicXML file is (src/musicxml), a line of music for each system on the sheet.
  if (written === 'staff') {
    const reading = await readStaffPages(pages, { progress: (n: number, of: number) => on.done?.(n, of) });
    const song = staffSong(reading);
    // The title printed above the music, from a PDF's own text.
    const texts = pages.map((p) => (p.text && p.text.pictured <= 0.5 ? p.text : null));
    const printed = texts.some(Boolean) ? readTypedSheet(texts.map((t) => t ?? BLANK_PAGE)) : null;
    head = { title: song.title || printed?.title || '', composer: song.composer, key: song.key, time: song.time, tempo: song.tempo || printed?.tempo || '' };
    for (const [i, l] of song.lines.entries()) {
      const system = reading.systems[song.systemOf[i]];
      if (system) await add(system.page, system.box, { parts: song.parts, words: 0, text: l.rows, key: l.key, section: l.section, via: 'staff' });
    }
    if (!found.length) throw new Error('No staff notation was found on this sheet. Try a clearer, straighter photo of the whole page.');
    if (song.problems.some((p) => p.startsWith('The time signature changes'))) on.note?.('The time signature changes in this piece. SolfaScores keeps one time for a song, so check the bars after the change.');
    on.lines?.([...found]);
    return { lines: found, heading: head, time: song.time, ai, stopped: false };
  }

  // 1. A typed PDF: read from its own text. A page that's one big picture (a scan) is read as a picture.
  // A handwritten PDF is read from its pictures: any text in it is a scanner's guess at the writing.
  const texts = pages.map((p) => (written !== 'hand' && p.text && p.text.pictured <= 0.5 ? p.text : null));
  const typed = texts.some(Boolean) ? readTypedSheet(texts.map((t) => t ?? BLANK_PAGE)) : null;
  const typedLines = typed && !typed.staff ? typed.lines : [];
  if (typed && typedLines.length) head = { title: typed.title, composer: '', key: typed.key, time: typed.time, tempo: typed.tempo };
  on.done?.(0, pages.length);
  for (let p = 0; p < pages.length; p++) {
    const onPage = typedLines.filter((l) => l.page === p);
    if (onPage.length) {
      const s = pages[p].pointScale ?? 1;
      for (const l of onPage) await add(p, { left: l.box[0] * s, top: l.box[1] * s, right: l.box[2] * s, bottom: l.box[3] * s }, l);
    } else {
      // 2. A photo or scanned page: the lines found by where the ink is, with SolfaScores' own model.
      let onPicture: FoundLine[] = [];
      let layout: PageLayout | undefined;
      try {
        const found = await findLinesOwn(pages[p].canvas, partsWanted);
        // A tilted photo comes back straightened: its lines are cut from that.
        pages[p] = { ...pages[p], canvas: found.page };
        onPicture = found.lines;
        layout = found.layout;
      } catch {
        // SolfaScores' reader didn't load: Claude finds the lines if it can.
      }
      // Claude groups the rows the app found into lines and parts, seeing the page (owner's request, 28 November
      // 2026: sheets mix three-part choruses, one-part verses, a cantor over the choir, and "it needs some
      // reasoning"). Its answer is kept only if it can be used; otherwise, or past the day's allowance, the
      // app's own lines stay. Not for a boxed sheet, read box by box already.
      // A page Claude says has no music (verses printed as text) gives no lines, and isn't looked at again.
      let grouped: ScanLayoutLine[] | null = null;
      if (layout && ai.anthropic && layout.rows.length) {
        try {
          const asked = numberedPage(layout);
          grouped = (await api.scanLayout(asked.image, asked.rows)).lines;
          if (grouped) onPicture = linesFromLayout(grouped, layout.rows, layout.k);
        } catch {
          // The app's own lines.
        }
      }
      if (!onPicture.length && !grouped && ai.anthropic && opts.findWithAi !== false) {
        // 3. The last resort: Claude finds the lines (not for many sheets at once, where a picture with no music
        // SolfaScores can find is more likely a photo that isn't a sheet).
        const small = await pageForFinding(pages[p]);
        const page = await api.scanPage(small.blob, small.width, small.height);
        head = { title: head.title || page.title, composer: head.composer || page.composer, key: head.key || page.key, time: head.time || page.time, tempo: head.tempo || page.tempo || '' };
        onPicture = page.lines.map((l) => ({ box: { top: l.top * small.scale, bottom: l.bottom * small.scale, left: l.left * small.scale, right: l.right * small.scale }, parts: l.parts, words: l.words, wordRows: [] }));
      }
      for (const l of onPicture) await add(p, l.box, l);
      // The heading above the first page's music (title, composer, key, time, and the tempo as printed), read by
      // Cloudflare's reader: SolfaScores' model reads only notes. On 51 handwritten pages it found the time on 28,
      // all right, and the key on 36 of 50, one wrong. (Not asked for a tempo alone: most sheets print none.)
      if (p === 0 && ai.cloudflare && onPicture.length && (!head.title || !head.key || !head.time)) {
        const h = pages[p].height;
        const top = Math.min(...onPicture.map((l) => l.box.top));
        try {
          const cut = await cutLine(pages[p], { left: 0, top: 0, right: pages[p].width, bottom: Math.min(h, Math.max(top + 0.01 * h, 0.12 * h)) });
          URL.revokeObjectURL(cut.url);
          const read = await api.scanHeading(cut.blob);
          head = { title: head.title || read.title, composer: head.composer || read.composer, key: head.key || read.key, time: head.time || read.time, tempo: head.tempo || read.tempo || '' };
        } catch {
          // No heading read: the time comes from the bars, and the person can set the key.
        }
      }
    }
    on.lines?.([...found]);
    on.done?.(p + 1, pages.length);
  }
  if (!found.length) throw new Error('No lines of sol-fa were found on this sheet. Try a clearer, straighter photo of the whole page.');

  // SolfaScores' own model reads the lines found in pictures, in the browser (free).
  on.stage?.('reading');
  const waiting = found.filter((l) => l.status === 'waiting');
  for (let i = 0; i < waiting.length; i++) {
    on.done?.(i, waiting.length);
    if (waiting[i].draft) continue;
    try {
      waiting[i].draft = (await readLineOwn(waiting[i].canvas, waiting[i].parts, waiting[i].words)).text;
    } catch {
      waiting[i].draft = '';
    }
  }
  // Rows of words in pictures: SolfaScores' model reads only notes, so Cloudflare's reader reads them.
  if (ai.cloudflare) {
    const rows = waiting.flatMap((l) => l.wordRows.map((w, k) => ({ l, w, k })));
    let next = 0;
    const worker = async () => {
      while (next < rows.length) {
        const { l, w, k } = rows[next++];
        try {
          const cut = w.pieces ? await cutPieces(pages[l.pageIndex], w.pieces) : await cutLine(pages[l.pageIndex], w.box);
          URL.revokeObjectURL(cut.url);
          const words = (await api.scanWords(cut.blob)).words;
          // A reader asked for the words sometimes names the notes instead ("fa - mi - re - doh").
          l.wordTexts[k] = { after: w.after, text: namesNotWords(words) ? '' : words };
        } catch {
          // No words for this row: the person can type them.
        }
      }
    };
    await Promise.all(Array.from({ length: READING_AT_ONCE }, worker));
  }

  // The time, as printed or from the bars read; then lines that fail the checker get AI help.
  const songTime = timeFor(head.time, found.map((l) => l.draft).filter(Boolean));
  on.stage?.('checking');
  on.done?.(0, found.length);
  let next = 0;
  let finished = 0;
  let stopped = false;
  const read: string[] = [];
  const lines = [...found];
  const worker = async () => {
    while (!stopped && next < lines.length) {
      const line = lines[next++];
      try {
        const text = await readOne(line, head, songTime, ai);
        if (text) read.push(text);
      } catch (e) {
        // Out of today's allowance: the other lines keep what the app read.
        stopped = true;
        on.note?.((e as Error).message);
      }
      on.done?.(++finished, lines.length);
    }
  };
  await Promise.all(Array.from({ length: READING_AT_ONCE }, worker));
  if (stopped) for (const l of lines.slice(next)) update(l.id, { status: l.draft.trim() ? 'read' : 'failed', text: withWords(l.draft, l.wordTexts) });
  return { lines: [...found], heading: head, time: timeFor(head.time, read.length ? read : lines.map((l) => l.draft)), ai, stopped };
}
