/**
 * Sol-fa pasted on the Paste sol-fa screen (src/app/paste.tsx), handed to the song editor (song-editor?from=paste)
 * like a scan's draft: the text as pasted, with the title, composer, key and time its heading gives. Kept in
 * memory, once.
 */
import type { ScanDraft } from '@/scan/draft';
import { parseSolfa, type Accompaniment } from '@/solfa';

let pasted: string | null = null;
let pastedAcc: Accompaniment | null = null;
let pastedWith: Pick<ScanDraft, 'sheet' | 'importId'> | null = null;

/**
 * `acc`: a MusicXML file's accompaniment (its piano or organ), kept with the song when it's saved. `also`: a MusicXML
 * file's PDF as its original sheet, and the song in Many sheets at once it came from.
 */
export const setPastedSolfa = (text: string, acc: Accompaniment | null = null, also: Pick<ScanDraft, 'sheet' | 'importId'> | null = null) => {
  pasted = text;
  pastedAcc = acc;
  pastedWith = also;
};

/**
 * The draft just taken, for a few seconds: the song editor's first render can be thrown away and run again as it
 * opens (its code loading), asking a second time, and a second answer of nothing opened it with no title, music or
 * sheet (found 2 December 2026, a MusicXML file's PDF lost on the way).
 */
let taken: { draft: ScanDraft; at: number } | null = null;
const TAKEN_FOR_MS = 5000;

/** The pasted song as a draft for the editor, taken once (null if nothing was pasted); asked again at once, the same. */
export function takePastedDraft(now = Date.now()): ScanDraft | null {
  if (!pasted) return taken && now - taken.at < TAKEN_FOR_MS ? taken.draft : null;
  const text = pasted;
  const accompaniment = pastedAcc;
  const also = pastedWith;
  pasted = null;
  pastedAcc = null;
  pastedWith = null;
  const { meta } = parseSolfa(text);
  const draft: ScanDraft = {
    title: meta.title ?? '',
    composer: meta.composer ?? '',
    doh: meta.key?.semitone ?? 0,
    time: meta.time,
    solfa: text,
    sheet: also?.sheet ?? null,
    ...(accompaniment ? { accompaniment } : {}),
    ...(also?.importId ? { importId: also.importId } : {}),
  };
  taken = { draft, at: now };
  return draft;
}
