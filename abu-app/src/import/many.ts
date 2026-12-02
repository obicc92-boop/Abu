/**
 * Many sheets at once (src/app/bring-in.tsx; the owner, 2 December 2026: "When composers start to upload it will be
 * tedious and discouraging to upload one-by-one"): the songs brought in from a folder, many files, a zip or a share
 * from WhatsApp, kept on this phone with their files (IndexedDB) until each is saved or taken off the list, and read
 * one after another while SolfaScores is open, the way Scan a sheet reads one (src/scan/read-sheet.ts). Each song read
 * becomes an unfinished scan (src/scan/saved.web.ts) the person checks line by line on Check the reading and saves as
 * any scan; a MusicXML file opens straight in the song editor. Nothing goes on the site before the person saves it.
 *
 * AI reading costs money, so the day's allowance (abu-api src/domain/scan.ts) holds here as on Scan a sheet: when it's
 * used up the reading stops, the rest waiting for the next day, unless the person asks to read them now with
 * SolfaScores alone. A picture SolfaScores finds no music on isn't sent to an AI to look for it (it's likelier a
 * photo that isn't a sheet).
 */
import { createStore, del, delMany, get, set, values, type UseStore } from 'idb-keyval';
import { useSyncExternalStore } from 'react';

import { api } from '@/api/client';
import { readSetting, writeSetting } from '@/lib/storage';
import { tidyTitle } from '@/scan/line-text';
import { MARKS_KEY, NO_AI, readSheet, type SavedLine, type Stage, type Written } from '@/scan/read-sheet';
import { forgetScan, saveScan } from '@/scan/saved';

import { sortIntoSongs, kindOf, hiddenFile, type InFile, type SongKind } from './sort';
import { isZip, zipEntries, zipFile } from './zip';

export interface ManyFile {
  /** Where the file is kept. */
  key: string;
  name: string;
  type: string;
  size: number;
}

export type ManyStatus = 'waiting' | 'reading' | 'ready' | 'saved' | 'failed';

export interface ManySong {
  id: string;
  /** Its place in the list. */
  order: number;
  title: string;
  kind: SongKind;
  /** The pages in order; for MusicXML, the file and then its PDF, if any. */
  files: ManyFile[];
  /** How the sheet is written, as the person says (not for MusicXML). */
  written: Written | null;
  status: ManyStatus;
  /** Read: the unfinished scan to check. */
  scanId?: string;
  /** Saved: the song. */
  songId?: string;
  error?: string;
  /** Lines of music found. */
  lines?: number;
  addedAt: number;
}

export interface ManyState {
  songs: ManySong[];
  loaded: boolean;
  /** Reading now, and which song, how far. */
  reading: { id: string; stage: Stage; n: number; of: number } | null;
  /** Why the reading stopped before the end (today's AI allowance used up), or null. */
  paused: string | null;
  /** Read the rest with SolfaScores alone (the person asked, the allowance being used up). */
  withoutAi: boolean;
  /** Voice parts in each line, for photos and scans (0: SolfaScores works it out). */
  partsWanted: number;
}

/** At most this many songs on the list at once (not counting those saved). */
export const MOST_SONGS = 300;
const PARTS_KEY = 'abu.manyParts';

let state: ManyState = { songs: [], loaded: false, reading: null, paused: null, withoutAi: false, partsWanted: Number(readSetting(PARTS_KEY) ?? 4) || 0 };
const listeners = new Set<() => void>();
const emit = (patch: Partial<ManyState>) => {
  state = { ...state, ...patch };
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The list and the reading, as they change. */
export const useMany = (): ManyState => useSyncExternalStore(subscribe, () => state, () => state);

let stores: { songs: UseStore; files: UseStore } | null = null;
function open() {
  if (!stores && typeof indexedDB !== 'undefined') {
    stores = { songs: createStore('solfascores-many', 'songs'), files: createStore('solfascores-many-files', 'files') };
  }
  return stores;
}

const byOrder = (a: ManySong, b: ManySong) => a.order - b.order;
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Every song on the list, as kept on the phone (for the Songs tab's "Carry on", without loading the reader). */
export async function keptSongs(): Promise<ManySong[]> {
  const s = open();
  if (!s) return [];
  try {
    return (await values<ManySong>(s.songs)).sort(byOrder);
  } catch {
    return [];
  }
}

/** Reads the list from the phone, once; a song that was being read when SolfaScores closed waits to be read again. */
export async function loadMany(): Promise<void> {
  if (state.loaded) return;
  const songs = (await keptSongs()).map((x) => (x.status === 'reading' ? { ...x, status: 'waiting' as const } : x));
  emit({ songs, loaded: true });
}

async function put(id: string, patch: Partial<ManySong>): Promise<ManySong | null> {
  const at = state.songs.find((x) => x.id === id);
  if (!at) return null;
  const next = { ...at, ...patch };
  emit({ songs: state.songs.map((x) => (x.id === id ? next : x)) });
  const s = open();
  if (s) await set(id, next, s.songs).catch(() => undefined);
  return next;
}

/** A file brought in: from a folder or the file picker (its path in the folder), or shared to SolfaScores. */
export interface Brought {
  file: Blob;
  name: string;
  /** Its place in the folder chosen ("Choir/Ave Maria.pdf"), or its name. */
  path: string;
  type: string;
  /** Its size, for a file in a zip left unopened (`file` is then empty). */
  size?: number;
}

/** What adding found: songs added, files left out and why, and songs not added for being over the list's limit. */
export interface Added {
  added: number;
  left: { name: string; why: string }[];
  over: number;
}

/** A zip's files that could be sheets, each read from the zip as it's needed. */
async function unzipSheets(zip: Brought, left: Added['left']): Promise<Brought[]> {
  let entries;
  try {
    entries = await zipEntries(zip.file);
  } catch (e) {
    left.push({ name: zip.name, why: (e as Error).message });
    return [];
  }
  const out: Brought[] = [];
  const base = zip.path.replace(/\.zip$/i, '');
  for (const e of entries) {
    const name = e.name.split('/').pop() ?? e.name;
    const path = `${base}/${e.name}`;
    if (hiddenFile(e.name)) continue;
    const kind = kindOf({ name, type: '' });
    // Only sheets are unpacked: a chat's voice notes and videos are listed as left out, unopened.
    if (!kind || kind === 'zip' || e.size > 20 * 1024 * 1024) {
      out.push({ file: new Blob([]), name, path, type: '', size: e.size });
      continue;
    }
    try {
      const bytes = await zipFile(zip.file, e);
      out.push({ file: new Blob([bytes.slice().buffer as ArrayBuffer], { type: typeOf(name) }), name, path, type: typeOf(name) });
    } catch (err) {
      left.push({ name, why: (err as Error).message });
    }
  }
  return out;
}

/** A type for a file known by its name (files unpacked from a zip have none). */
function typeOf(name: string): string {
  const e = (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? '').toLowerCase();
  return ({ pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' } as Record<string, string>)[e] ?? '';
}

/**
 * Adds files to the list as songs (src/import/sort.ts), zips opened: their files kept on the phone, each song waiting
 * to be read (`written`: how they're written, if the person has said). Starts the reading when it can.
 */
export async function addFiles(files: Brought[], written: Written | null): Promise<Added> {
  await loadMany();
  const left: Added['left'] = [];
  const all: Brought[] = [];
  for (const f of files) {
    if (kindOf(f) === 'zip' || (!kindOf(f) && (await isZip(f.file).catch(() => false)))) all.push(...(await unzipSheets(f, left)));
    else all.push(f);
  }
  const sizes = all.map((f) => f.size ?? f.file.size);
  const sorted = sortIntoSongs(all.map((f, i) => ({ name: f.name, path: f.path, type: f.type, size: sizes[i] }) satisfies InFile));
  left.push(...sorted.left);
  const room = Math.max(0, MOST_SONGS - state.songs.filter((x) => x.status !== 'saved').length);
  const taking = sorted.songs.slice(0, room);
  const s = open();
  if (!s) throw new Error('This browser can’t keep files for SolfaScores. Try Chrome, outside a private window.');
  let order = Math.max(0, ...state.songs.map((x) => x.order)) + 1;
  const songs: ManySong[] = [];
  try {
    for (const song of taking) {
      const id = newId();
      const kept: ManyFile[] = [];
      for (const [k, i] of song.files.entries()) {
        const f = all[i];
        const key = `${id}:${k}`;
        await set(key, f.file, s.files);
        kept.push({ key, name: f.name, type: f.type || typeOf(f.name), size: sizes[i] });
      }
      const next: ManySong = { id, order: order++, title: song.title || 'Untitled sheet', kind: song.kind, files: kept, written: song.kind === 'musicxml' ? null : written, status: song.kind === 'musicxml' ? 'ready' : 'waiting', addedAt: Date.now() };
      await set(id, next, s.songs);
      songs.push(next);
    }
  } catch {
    if (songs.length) emit({ songs: [...state.songs, ...songs] });
    throw new Error(songs.length ? `${songs.length} were added, then this phone’s storage was full. Save or remove some songs, then add the rest.` : 'This phone’s storage is full. Free some space, then try again.');
  }
  emit({ songs: [...state.songs, ...songs] });
  void readAll();
  return { added: songs.length, left, over: sorted.songs.length - taking.length };
}

/** How the songs not read yet are written (the ones given, or all of them waiting). */
export async function setWritten(written: Written, ids?: string[]): Promise<void> {
  for (const x of state.songs) {
    if ((ids ? ids.includes(x.id) : x.status === 'waiting' || x.status === 'failed') && x.kind !== 'musicxml') {
      await put(x.id, { written, ...(x.status === 'failed' ? { status: 'waiting', error: undefined } : {}) });
    }
  }
  void readAll();
}

/** Voice parts in each line, for the photos and scans still to be read. */
export function setPartsWanted(n: number): void {
  writeSetting(PARTS_KEY, String(n));
  emit({ partsWanted: n });
}

/** Photos that are pages of the song above, put with it (both waiting, or failed, to be read again). */
export async function joinWithAbove(id: string): Promise<void> {
  const list = [...state.songs].sort(byOrder);
  const i = list.findIndex((x) => x.id === id);
  const above = list[i - 1];
  const song = list[i];
  if (!song || !above || song.kind !== 'photos' || above.kind !== 'photos') return;
  await forgetRead(above);
  await put(above.id, { files: [...above.files, ...song.files], status: 'waiting', error: undefined, scanId: undefined, lines: undefined });
  await dropSong(song, false);
  void readAll();
}

/** A song of several photos as a song for each photo. */
export async function separatePages(id: string): Promise<void> {
  const song = state.songs.find((x) => x.id === id);
  if (!song || song.kind !== 'photos' || song.files.length < 2) return;
  await forgetRead(song);
  const s = open();
  const rest: ManySong[] = song.files.slice(1).map((f, k) => ({ ...song, id: newId(), order: song.order + (k + 1) / (song.files.length + 1), title: f.name.replace(/\.[a-z0-9]+$/i, ''), files: [f], status: 'waiting', error: undefined, scanId: undefined, lines: undefined }));
  await put(id, { files: [song.files[0]], status: 'waiting', error: undefined, scanId: undefined, lines: undefined });
  if (s) for (const x of rest) await set(x.id, x, s.songs).catch(() => undefined);
  emit({ songs: [...state.songs, ...rest].sort(byOrder) });
  void readAll();
}

/** A song read before, its reading forgotten (to be read again). */
async function forgetRead(song: ManySong) {
  if (song.scanId) await forgetScan(song.scanId);
}

async function dropSong(song: ManySong, files = true) {
  const s = open();
  await forgetRead(song);
  if (s) {
    await del(song.id, s.songs).catch(() => undefined);
    if (files) await delMany(song.files.map((f) => f.key), s.files).catch(() => undefined);
  }
  emit({ songs: state.songs.filter((x) => x.id !== song.id) });
}

/** Takes a song off the list, with its files and its reading. */
export async function removeSong(id: string): Promise<void> {
  const song = state.songs.find((x) => x.id === id);
  if (song) await dropSong(song);
}

/** Takes the saved songs off the list. */
export async function clearSaved(): Promise<void> {
  for (const x of state.songs.filter((y) => y.status === 'saved')) await dropSong(x);
}

/** A song that couldn't be read, to be read again. */
export async function tryAgain(id: string): Promise<void> {
  await put(id, { status: 'waiting', error: undefined });
  void readAll();
}

/** Marks a song saved (the song editor, as it saves one that came from here). Its files are no longer needed. */
export async function markSaved(id: string, songId: string): Promise<void> {
  await loadMany();
  const song = state.songs.find((x) => x.id === id);
  if (!song) return;
  const s = open();
  if (s) await delMany(song.files.map((f) => f.key), s.files).catch(() => undefined);
  await put(id, { status: 'saved', songId, scanId: undefined, files: song.files.map((f) => ({ ...f, key: '' })) });
}

/** A song's files, as kept. */
export async function songFiles(song: ManySong): Promise<Blob[]> {
  const s = open();
  if (!s) throw new Error('This browser can’t keep files for SolfaScores.');
  const out: Blob[] = [];
  for (const f of song.files) {
    const b = await get<Blob>(f.key, s.files);
    if (!b) throw new Error('This song’s file is no longer on this phone. Remove it and add it again.');
    out.push(b);
  }
  return out;
}

/** A song couldn't be read: why, to show. */
export async function markFailed(id: string, error: string): Promise<void> {
  await put(id, { status: 'failed', error });
}

/** Reads the rest now with SolfaScores alone, today's AI allowance being used up. */
export function readWithoutAi(): void {
  emit({ withoutAi: true, paused: null });
  void readAll();
}

let running = false;

/**
 * Reads the songs waiting, one after another, while SolfaScores is open (anywhere in it). Each read becomes an
 * unfinished scan to check. Stops when there's none left, or today's AI allowance is used up.
 */
export async function readAll(): Promise<void> {
  if (running) return;
  running = true;
  try {
    await loadMany();
    emit({ paused: null });
    for (;;) {
      const next = [...state.songs].sort(byOrder).find((x) => x.status === 'waiting' && x.written && x.kind !== 'musicxml');
      if (!next) break;
      // Today's AI allowance: none left, the rest wait for tomorrow (or for "Read them now without AI").
      const allowance = state.withoutAi ? null : await api.scanAllowance().catch(() => null);
      const hasAi = !!(allowance?.readers?.anthropic || allowance?.readers?.cloudflare);
      if (allowance && hasAi && (allowance.pages <= 0 || allowance.lines <= 0)) {
        emit({ paused: 'Today’s AI reading is used up.' });
        break;
      }
      await readOne(next.id);
      if (state.paused) break;
    }
  } finally {
    running = false;
    emit({ reading: null });
  }
}

async function readOne(id: string) {
  const song = await put(id, { status: 'reading', error: undefined });
  if (!song?.written) return;
  emit({ reading: { id, stage: 'finding', n: 0, of: 1 } });
  try {
    const blobs = await songFiles(song);
    const progress = (patch: Partial<NonNullable<ManyState['reading']>>) => {
      if (state.reading?.id === id) emit({ reading: { ...state.reading, ...patch } });
    };
    const got = await readSheet(
      blobs.map((file, i) => ({ file, type: song.files[i].type })),
      { written: song.written, partsWanted: state.partsWanted, marksAi: readSetting(MARKS_KEY) !== 'off', findWithAi: false, ...(state.withoutAi ? { ai: NO_AI } : {}) },
      { stage: (stage) => progress({ stage, n: 0, of: 1 }), done: (n, of) => progress({ n, of }) },
    );
    const scanId = newId();
    const lines: SavedLine[] = got.lines.map(({ blob: _blob, url: _url, canvas: _canvas, ...l }) => l);
    await saveScan<SavedLine>(
      { id: scanId, savedAt: Date.now(), phase: 'check', current: 0, heading: got.heading, time: got.time, lines, sheet: { name: song.files[0].name, type: song.files[0].type, size: song.files[0].size }, importId: id },
      Object.fromEntries(got.lines.map((l) => [l.id, l.blob])),
      blobs[0],
    );
    for (const l of got.lines) URL.revokeObjectURL(l.url);
    // (Taken off the list while it was read: its reading isn't kept.)
    if (!(await put(id, { status: 'ready', scanId, lines: got.lines.length, title: tidyTitle(got.heading.title) || song.title }))) await forgetScan(scanId);
    // The allowance ran out partway: this song's other lines kept what SolfaScores read; the rest wait.
    if (got.stopped) emit({ paused: 'Today’s AI reading is used up.' });
  } catch (e) {
    await put(id, { status: 'failed', error: (e as Error).message || 'This sheet couldn’t be opened.' });
  }
}
