/**
 * Original sheets on phones' own app: kept for offline use in the app's own storage, one folder a song (named from
 * the server's file name, so it keeps its .pdf or .jpg), fetched with the session cookie (a group's song's sheet is
 * the group's only). Opened with the phone's own apps (a PDF reader, the gallery) through the share sheet, from the
 * kept copy when there is one, so it opens without data. The browser's version is sheets-cache.web.ts.
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { sheetUrl } from '@/api/client';
import { authCookie } from '@/auth/client';

import { networkKind } from './network';

export function connectionKind(): 'wifi' | 'cellular' | 'unknown' {
  return networkKind();
}
/** Phones have no browser data saver to follow (SolfaScores' own is in Me). */
export function browserSavesData(): boolean {
  return false;
}
export const canKeepSheets = () => true;

const root = () => new Directory(Paths.document, 'sheets');
const songIdOf = (url: string) => /\/songs\/([^/]+)\/sheet/.exec(url)?.[1] ?? null;
const folderOf = (songId: string) => new Directory(root(), decodeURIComponent(songId).replace(/[^\w.-]+/g, '_'));

/** The kept copy of a song's sheet, if there is one. */
function keptFile(songId: string): File | null {
  const dir = folderOf(songId);
  if (!dir.exists) return null;
  return (dir.list().find((x) => x instanceof File) as File | undefined) ?? null;
}

async function fetchSheet(songId: string): Promise<File> {
  const dir = folderOf(songId);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const cookie = await authCookie();
  return File.downloadFileAsync(sheetUrl(songId), dir, { headers: cookie ? { Cookie: cookie } : {}, idempotent: true });
}

/** Keeps each sheet not kept yet. Returns how many are kept now. */
export async function keepSheets(urls: string[]): Promise<number> {
  let kept = 0;
  for (const url of urls) {
    const id = songIdOf(url);
    if (!id) continue;
    try {
      if (!keptFile(id)) await fetchSheet(id);
      kept++;
    } catch {
      // No connection or the sheet is gone: try again next time.
    }
  }
  return kept;
}

export async function keptSheetCount(): Promise<number> {
  const r = root();
  if (!r.exists) return 0;
  return r.list().filter((d) => d instanceof Directory && d.list().some((x) => x instanceof File)).length;
}

export async function clearSheets(): Promise<void> {
  const r = root();
  if (r.exists) r.delete();
}

/** Opens a song's original sheet with the phone's own apps: the kept copy, or fetched now (and kept). */
export async function openSheet(songId: string, type?: string | null): Promise<void> {
  const file = keptFile(songId) ?? (await fetchSheet(songId));
  await Sharing.shareAsync(file.uri, { mimeType: type ?? undefined, dialogTitle: 'Open the original sheet' });
}
