/**
 * Sol-fa pasted on the Paste sol-fa screen (src/app/paste.tsx), handed to the song editor (song-editor?from=paste)
 * like a scan's draft: the text as pasted, with the title, composer, key and time its heading gives. Kept in
 * memory, once.
 */
import type { ScanDraft } from '@/scan/draft';
import { parseSolfa, type Accompaniment } from '@/solfa';

let pasted: string | null = null;
let pastedAcc: Accompaniment | null = null;

/** `acc`: a MusicXML file's accompaniment (its piano or organ), kept with the song when it's saved. */
export const setPastedSolfa = (text: string, acc: Accompaniment | null = null) => {
  pasted = text;
  pastedAcc = acc;
};

/** The pasted song as a draft for the editor, taken once (null if nothing was pasted). */
export function takePastedDraft(): ScanDraft | null {
  if (!pasted) return null;
  const text = pasted;
  const accompaniment = pastedAcc;
  pasted = null;
  pastedAcc = null;
  const { meta } = parseSolfa(text);
  return { title: meta.title ?? '', composer: meta.composer ?? '', doh: meta.key?.semitone ?? 0, time: meta.time, solfa: text, sheet: null, ...(accompaniment ? { accompaniment } : {}) };
}
