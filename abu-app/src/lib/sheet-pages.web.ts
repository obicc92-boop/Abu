/**
 * A song's original sheet shown inside SolfaScores (the owner, 2 December 2026: "Original Score Opens Outside the
 * Site… Can it be done so it opens in the site?"): its PDF's pages drawn by pdf.js (the same that reads scanned
 * sheets, public/pdfjs) as pictures, page by page, or its photo as it is. Fetched as any sheet is, so a sheet kept
 * for offline comes from the phone (the service worker's "abu-sheets").
 */
import { sheetUrl } from '@/api/client';
import { pdfjs } from '@/scan/pages.web';

export const showSheetsHere = true;

export interface SheetPicture {
  url: string;
  width: number;
  height: number;
}

/** Pages are drawn this wide: sharp at twice a phone's width, and zoomed in a little. */
const PAGE_WIDTH = 1800;
/** The most pages drawn (a hymn book's PDF can run on). */
const MAX_PAGES = 40;

/**
 * Each page of a song's sheet as a picture, given to `onPage` as it's ready (the first can be read while the rest
 * are drawn). Its pictures' addresses are let go by `release`. Resolves with how many pages there are.
 */
export async function sheetPages(songId: string, onPage: (page: SheetPicture, index: number, count: number) => void, stopped: () => boolean): Promise<number> {
  const res = await fetch(sheetUrl(songId), { credentials: 'include' });
  if (!res.ok) throw new Error(res.status === 404 ? 'This song has no sheet any more.' : 'The sheet didn’t open. Check your connection and try again.');
  const blob = await res.blob();
  const type = (res.headers.get('content-type') ?? blob.type).split(';')[0].trim();
  if (type !== 'application/pdf') {
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' }).catch(() => null);
    onPage({ url: URL.createObjectURL(blob), width: bitmap?.width ?? 1000, height: bitmap?.height ?? 1400 }, 0, 1);
    bitmap?.close();
    return 1;
  }
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: await blob.arrayBuffer(), wasmUrl: '/pdfjs/wasm/', standardFontDataUrl: '/pdfjs/standard_fonts/', isEvalSupported: false }).promise;
  const count = Math.min(doc.numPages, MAX_PAGES);
  for (let n = 1; n <= count && !stopped(); n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: PAGE_WIDTH / base.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const picture = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9));
    if (!picture || stopped()) break;
    onPage({ url: URL.createObjectURL(picture), width: canvas.width, height: canvas.height }, n - 1, count);
  }
  return count;
}

/** Lets go of the pictures' addresses, once the sheet is closed. */
export function release(pages: SheetPicture[]): void {
  for (const p of pages) URL.revokeObjectURL(p.url);
}
