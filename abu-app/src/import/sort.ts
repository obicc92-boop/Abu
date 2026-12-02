/**
 * Sorting the files someone brings in at once (a folder, many files, a zip: src/app/bring-in.tsx) into songs. Pure.
 *
 * - A PDF is a song.
 * - A MusicXML file is a song; a PDF beside it with the same name (MuseScore writes both) is its original sheet.
 * - A photo is a song, and photos that say they're pages of one ("Ave Maria page 2", "Ave Maria p3",
 *   "Ave Maria (2)") are one song, in page order. Names a phone or WhatsApp gives ("IMG-20261201-WA0012") say
 *   nothing, so those photos stay a song each, for the person to join.
 * - Anything else (a chat's text, voice notes, videos, stickers) is left out, and so are copies of a file, files too
 *   big to read and pictures too small to be a sheet.
 */
import { titleFromFile } from '@/scan/unfinished';

export interface InFile {
  name: string;
  /** Where it was in the folder or zip chosen ("Choir/Christmas/Ave Maria.pdf"); its name for a file chosen alone. */
  path: string;
  type: string;
  size: number;
}

export type SongKind = 'pdf' | 'photos' | 'musicxml';

export interface SortedSong {
  title: string;
  kind: SongKind;
  /** The files, as places in the list given: the pages in order; for MusicXML, the file and then its PDF, if any. */
  files: number[];
}

export interface Sorted {
  songs: SortedSong[];
  /** Files left out, and why ("a voice note or video"). Hidden and system files aren't listed. */
  left: { name: string; why: string }[];
}

/** A sheet can be read up to this size (as on Scan a sheet). */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** A picture smaller than this is a thumbnail or an emoji, not a sheet. */
const SMALLEST_PHOTO = 12 * 1024;
/** Pages of one song, at most (Scan a sheet reads up to 8). */
const MOST_PAGES = 8;

const ext = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? '').toLowerCase();
const PHOTO_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']);
const MUSICXML_EXT = new Set(['mxl', 'musicxml', 'xml']);

export type FileKind = 'pdf' | 'photo' | 'musicxml' | 'zip';

/** What a file is, by its name first (a phone often gives no type, or a wrong one), else by its type. */
export function kindOf(f: Pick<InFile, 'name' | 'type'>): FileKind | null {
  const e = ext(f.name);
  const t = (f.type || '').toLowerCase();
  if (e === 'pdf' || t === 'application/pdf') return 'pdf';
  if (e === 'zip' || t === 'application/zip' || t === 'application/x-zip-compressed') return 'zip';
  if (MUSICXML_EXT.has(e) || t.includes('musicxml')) return 'musicxml';
  if (PHOTO_EXT.has(e) || /^image\/(jpeg|png|webp|heic|heif)$/.test(t)) return 'photo';
  return null;
}

/** A file to pass over without a word: hidden ones, a Mac's resource files, a zip's leftovers from a Mac. */
export const hiddenFile = (path: string) => /(^|\/)(__MACOSX\/|\.)/.test(path) || /(^|\/)(Thumbs\.db|desktop\.ini)$/i.test(path);

const folderOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
const stem = (name: string) => name.replace(/\.[a-z0-9]+$/i, '');

/** "Ave Maria page 2" → "Ave Maria", 2; "Ave Maria (3)" → 3. A name that says it's a page, and which. */
export function pageOf(name: string): { base: string; page: number } | null {
  // The word for a page after a space or the like ("Worship 2" is no page of "Worshi").
  const m = /^(.*?)(?:[\s_\-.,]*\(\s*(\d{1,2})\s*\)|[\s_\-.,]+(?:page|pg|pp?|pt|part|side)[\s_\-.]*(\d{1,2}))$/i.exec(stem(name));
  if (!m || !m[1].trim()) return null;
  return { base: m[1].trim(), page: Number(m[2] ?? m[3]) };
}

/** Names a phone, a scanner app or WhatsApp gives a picture: they don't say which song it is. */
export function madeUpName(base: string): boolean {
  if ((base.match(/[a-z]/gi) ?? []).length < 3) return true;
  return /^(img|dsc|dscn|dcim|pxl|mvimg|photo|image|picture|pic|scan|scanned|screenshot|screen[\s_-]?shot|whatsapp|wa|cam[\s_-]?scanner|doc|document|file|page)([\s_\-.]|\d|$)/i.test(base);
}

const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
/** A song's title from a file's name, without the number a WhatsApp chat's export puts first ("00000007-Gloria.pdf"). */
const titleOf = (name: string) => titleFromFile(name.replace(/^\d{8}-/, ''));

/** The files, as songs: see the top of this file. */
export function sortIntoSongs(files: readonly InFile[]): Sorted {
  const left: Sorted['left'] = [];
  // Folder by folder, then by name, a song's pages together in page order ("Ave Maria" before "Ave Maria page 2").
  const key = (f: InFile) => {
    const p = pageOf(f.name);
    return { folder: folderOf(f.path), base: p?.base ?? stem(f.name), page: p?.page ?? 0 };
  };
  const order = files
    .map((f, i) => ({ f, i, k: key(f) }))
    .sort((a, b) => natural.compare(a.k.folder, b.k.folder) || natural.compare(a.k.base, b.k.base) || a.k.page - b.k.page || natural.compare(a.f.name, b.f.name));
  const seen = new Set<string>();
  const kept: { f: InFile; i: number; kind: Exclude<FileKind, 'zip'> }[] = [];
  for (const { f, i } of order) {
    if (hiddenFile(f.path)) continue;
    const kind = kindOf(f);
    if (!kind || kind === 'zip') {
      left.push({ name: f.name, why: kind === 'zip' ? 'a zip inside a zip' : 'not a sheet (a chat’s text, a voice note, a video…)' });
      continue;
    }
    if (kind === 'photo' && /^STK-/i.test(f.name)) {
      left.push({ name: f.name, why: 'a sticker' });
      continue;
    }
    if (f.size > MAX_FILE_BYTES) {
      left.push({ name: f.name, why: 'over 20 MB' });
      continue;
    }
    if (kind === 'photo' && f.size < SMALLEST_PHOTO) {
      left.push({ name: f.name, why: 'too small to be a sheet' });
      continue;
    }
    // The same file twice (a chat's export, or a file sent again): kept once.
    const same = `${f.name.toLowerCase()}|${f.size}`;
    if (seen.has(same)) {
      left.push({ name: f.name, why: 'a copy of another file' });
      continue;
    }
    seen.add(same);
    kept.push({ f, i, kind });
  }

  // A MusicXML file takes the PDF of the same name beside it as its original sheet.
  const pdfFor = new Map<number, number>();
  const taken = new Set<number>();
  for (const x of kept) {
    if (x.kind !== 'musicxml') continue;
    const twin = kept.find((y) => y.kind === 'pdf' && !taken.has(y.i) && folderOf(y.f.path) === folderOf(x.f.path) && stem(y.f.name).toLowerCase() === stem(x.f.name).toLowerCase());
    if (twin) {
      pdfFor.set(x.i, twin.i);
      taken.add(twin.i);
    }
  }

  const songs: SortedSong[] = [];
  for (let k = 0; k < kept.length; k++) {
    const x = kept[k];
    if (taken.has(x.i)) continue;
    if (x.kind === 'musicxml') {
      const pdf = pdfFor.get(x.i);
      songs.push({ title: titleOf(x.f.name), kind: 'musicxml', files: pdf === undefined ? [x.i] : [x.i, pdf] });
      continue;
    }
    if (x.kind === 'pdf') {
      songs.push({ title: titleOf(x.f.name), kind: 'pdf', files: [x.i] });
      continue;
    }
    // Photos: this one, and the ones after it in the same folder that say they're its next pages.
    const first = pageOf(x.f.name);
    const base = (first?.base ?? stem(x.f.name)).toLowerCase();
    const pages = [x.i];
    let last = first?.page ?? 1;
    if (!madeUpName(base)) {
      while (pages.length < MOST_PAGES && k + 1 < kept.length) {
        const y = kept[k + 1];
        const p = y.kind === 'photo' && folderOf(y.f.path) === folderOf(x.f.path) ? pageOf(y.f.name) : null;
        if (!p || p.base.toLowerCase() !== base || p.page <= last) break;
        pages.push(y.i);
        last = p.page;
        k++;
      }
    }
    songs.push({ title: titleOf(pages.length > 1 ? (first?.base ?? stem(x.f.name)) : x.f.name), kind: 'photos', files: pages });
  }
  return { songs, left };
}
