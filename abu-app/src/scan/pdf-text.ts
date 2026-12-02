/**
 * Typed sol-fa sheets read from the PDF's own text, with no pictures and no
 * AI: free, instant and exact when the sheet was typed (in Word, mostly) and
 * saved as a PDF. A port of abu-reader/scripts/pdf-text.py, which was
 * measured on the owner's sheets (92% of bars pass SolfaScores' checker as read).
 *
 * What it knows (from the owner's sheets):
 * - Table borders are bar lines. A typed "|" inside a bar is the medium
 *   accent, written "/" in SolfaScores. With no table, a typed "|" is a bar line.
 * - Octave marks are small figures or ticks set above or below a note, or
 *   the characters ¹ ² ₁ ₂. They become d' (up) and t1 (down).
 * - Four rows of notes are soprano, alto, tenor and bass, top to bottom.
 * - Many sheets print a line's upbeat in the first column of the next line,
 *   leaving the last beat of the line before it empty. It goes back there.
 *
 * - Musical markings (owner's request, 21 November 2026): a tempo printed in
 *   the heading ("Andante. M. 70") is the song's; one printed over a later
 *   line starts that line (`{Allegro}`); dynamics typed among the notes
 *   ("mf", "p", "cresc.") are kept in braces before the note after them.
 * - Notes underlined (a slur: sung to one syllable) are put in brackets,
 *   `(m'.d')`, from a short line drawn just under them (`withSlurs`).
 * - Repeats and jumps (owner's request, 21 November 2026): "D.C. al Fine",
 *   "Dal Segno", "Fine", "To Coda", a segno or coda sign, typed among the
 *   notes or printed on a row of their own, become `{D.C. al Fine}`,
 *   `{segno}` and so on (src/scan/repeats.ts) where they're printed
 *   (`jumpsRow`, `withJumps`).
 *
 * `pageText` takes what it needs from a pdf.js page; the rest is plain logic.
 * Positions are in PDF points, from the page's top left.
 */
import { readExpression, sectionName, TEMPO_WORDS } from '@/solfa';

import { sectionBeforeWords } from './line-text';
import { isSign, repeatMark } from './repeats';


/** A character on the page: its left and right edges, its baseline and type size, and any octave mark found for it. */
export interface PdfChar {
  c: string;
  x0: number;
  x1: number;
  y: number;
  size: number;
  mark: string;
  /** A bridge note's name in the old key ("s="), printed small and raised just before this note (ˢd). */
  pre?: string;
}

/** A drawn vertical line: x, top, bottom, and how thick it's drawn (when known). */
export type Seg = [number, number, number, number?];

export interface PageText {
  width: number;
  height: number;
  chars: PdfChar[];
  /** Vertical lines drawn on the page (a table's bar lines). */
  segs: Seg[];
  /** Long horizontal lines, which may separate one line of music from the next. */
  across: number[];
  /** Short lines drawn across (left, right, and how far down): a slur's underline, perhaps. */
  unders?: [number, number, number][];
  /** Characters in fonts that draw staff notation. */
  music: number;
  /**
   * How much of the page its biggest picture covers (0 to 1). A scanned
   * page is one big picture, and any text on it was guessed by a computer
   * (often badly): it's read as a picture instead.
   */
  pictured: number;
}

/** A line of music as read: its rows of notes ("n") and words ("w"), and where it's printed. */
export interface TypedLine {
  page: number;
  /** In PDF points: left, top, right, bottom. */
  box: [number, number, number, number];
  rows: ['n' | 'w', string][];
}

export interface TypedSheet {
  title: string;
  key: string;
  time: string;
  /** The tempo printed in the heading, as printed ("Andante. M. 70", "Larghetto, M. 79"), or "". */
  tempo: string;
  /**
   * Each line as SolfaScores text (S, A, T, B rows with W rows of words), with its parts and where it's printed;
   * `lined` is the same with the parts' bar lines lined up by where they're printed, when that differs; `key`,
   * a new key printed at its start (see `keyPrinted`); `section`, a section's label printed above it or before its first row
   * ("CHORUS", "Ref.": `sectionName` in src/solfa/sections.ts).
   */
  lines: { page: number; box: TypedLine['box']; parts: string[]; words: number; text: string; lined?: string; key?: string; section?: string }[];
  /** A staff score with sol-fa printed with it: its text is only part of the music. */
  staff: boolean;
}

/* ---------- From a pdf.js page ---------- */

interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
  fontName: string;
}
interface PdfViewport {
  width: number;
  height: number;
  convertToViewportPoint(x: number, y: number): number[];
}
/** What's used of a pdf.js page (pdfjs-dist 5). */
export interface PdfJsPage {
  getViewport(o: { scale: number }): PdfViewport;
  getTextContent(o?: { disableNormalization?: boolean }): Promise<{ items: object[] }>;
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[] }>;
  commonObjs: { has(id: string): boolean; get(id: string): unknown };
}
/** The drawing operations used, by name (pdf.js's OPS). */
export type PdfOps = Record<string, number>;

/** A segno and a coda sign as a music font may give them (Unicode's, and SMuFL's in fonts such as Bravura): kept as text. */
const MUSIC_SIGNS = ['𝄋', '𝄌', '\uE047', '\uE048'];
// Fonts that draw staff notation (notes, clefs, rests); their characters aren't text.
const MUSIC_FONT = /opus|maestro|bravura|petrucci|sonata|leland|emmentaler|engraver|jazz|november|helsinki|reprise|norfolk|inkpen|finale|sibelius|musescore|music/i;

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
/** The matrix that applies `inner`, then `outer` (PDF's "cm": the new matrix goes inside the current one). */
const compose = (outer: Matrix, inner: number[]): Matrix => [
  inner[0] * outer[0] + inner[1] * outer[2],
  inner[0] * outer[1] + inner[1] * outer[3],
  inner[2] * outer[0] + inner[3] * outer[2],
  inner[2] * outer[1] + inner[3] * outer[3],
  inner[4] * outer[0] + inner[5] * outer[2] + outer[4],
  inner[4] * outer[1] + inner[5] * outer[3] + outer[5],
];
const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** A glyph as pdf.js's operator list gives it in a showText. */
interface PdfGlyph {
  unicode?: string;
  width?: number;
  isSpace?: boolean;
}

/** The graphics state that matters here, saved and restored with the page's "q" and "Q". */
interface Gfx {
  ctm: Matrix;
  lineWidth: number;
  /** What can be seen, on the page: left, top, right, bottom. */
  clip: [number, number, number, number];
  font: { size: number; dir: number; matrix: number[]; music: boolean };
  charSpacing: number;
  wordSpacing: number;
  hScale: number;
  rise: number;
  leading: number;
  invisible: boolean;
}

/**
 * The page's characters (in reading fonts), drawn lines and staff-font count, from pdf.js.
 *
 * The characters come from the drawing operations, as the page is painted:
 * each glyph where it's drawn and as wide as its font makes it, leaving out
 * what's hidden (clipped away, or invisible text). When that finds nothing,
 * pdf.js's text content is used instead, each run of text split evenly.
 */
export async function pageText(page: PdfJsPage, OPS: PdfOps): Promise<PageText> {
  const vp = page.getViewport({ scale: 1 });
  const at = (x: number, y: number) => vp.convertToViewportPoint(x, y) as [number, number];
  // The operator list first: it loads the fonts, whose names tell staff-notation fonts apart.
  const ops = await page.getOperatorList();
  const fontOf = (id: string): { name: string; matrix?: number[] } => {
    try {
      const f = page.commonObjs.has(id) ? (page.commonObjs.get(id) as { name?: string; fontMatrix?: number[] } | undefined) : undefined;
      return { name: f?.name ?? '', matrix: f?.fontMatrix ? Array.from(f.fontMatrix) : undefined };
    } catch {
      return { name: '' };
    }
  };

  // Drawn lines: the table's bar lines and the rules between lines of music.
  const segs: Seg[] = [];
  const across: number[] = [];
  const unders: [number, number, number][] = [];
  const long = 0.3 * vp.width;
  let pictured = 0;
  const chars: PdfChar[] = [];
  let music = 0;
  const stack: Gfx[] = [];
  let g: Gfx = {
    ctm: IDENTITY,
    lineWidth: 1,
    clip: [-Infinity, -Infinity, Infinity, Infinity],
    font: { size: 0, dir: 1, matrix: [0.001, 0, 0, 0.001, 0, 0], music: false },
    charSpacing: 0,
    wordSpacing: 0,
    hScale: 1,
    rise: 0,
    leading: 0,
    invisible: false,
  };
  let clipNext = false;
  // The text matrix, and where the next glyph goes in it (pdf.js's current.x, y and lineX, Y).
  let tm: Matrix = IDENTITY;
  let tx = 0;
  let ty = 0;
  let lx = 0;
  let ly = 0;
  const scale = () => Math.sqrt(Math.abs(g.ctm[0] * g.ctm[3] - g.ctm[1] * g.ctm[2]));
  /** Narrows what can be seen to a box drawn in user space. */
  const clipTo = (x0: number, y0: number, x1: number, y1: number) => {
    const pts = [apply(g.ctm, x0, y0), apply(g.ctm, x1, y0), apply(g.ctm, x0, y1), apply(g.ctm, x1, y1)].map(([px, py]) => at(px, py));
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const [l, t, r, b] = g.clip;
    g.clip = [Math.max(l, Math.min(...xs)), Math.max(t, Math.min(...ys)), Math.min(r, Math.max(...xs)), Math.min(b, Math.max(...ys))];
  };
  const moveText = (x: number, y: number) => {
    lx += x;
    ly += y;
    tx = lx;
    ty = ly;
  };
  const fills = new Set([OPS.fill, OPS.eoFill]);
  const strokes = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);

  /** Places a showText's glyphs on the page, as pdf.js's canvas does, and moves on past them. */
  const show = (glyphs: (PdfGlyph | number)[]) => {
    const { size, dir, matrix } = g.font;
    const m = compose(g.ctm, tm);
    const hScale = g.hScale * dir;
    let x = 0;
    for (const glyph of glyphs) {
      if (typeof glyph === 'number') {
        x -= (glyph * size) / 1000;
        continue;
      }
      const advance = (Number(glyph.width) || 0) * size * matrix[0];
      const start = x;
      x += advance + ((glyph.isSpace ? g.wordSpacing : 0) + g.charSpacing) * dir;
      const text = glyph.unicode ?? '';
      if (!text || g.invisible) continue;
      if (g.font.music && !MUSIC_SIGNS.includes(text)) {
        music += Array.from(text).length;
        continue;
      }
      const [ox, oy] = at(...apply(m, tx + start * hScale, ty + g.rise));
      const [ex, ey] = at(...apply(m, tx + (start + advance) * hScale, ty + g.rise));
      const len = Math.hypot(ex - ox, ey - oy);
      if (len && Math.abs(ey - oy) > 0.1 * len) continue; // sideways text (labels down the margin)
      const [ux, uy] = at(...apply(m, tx + start * hScale, ty + g.rise + size));
      const height = Math.hypot(ux - ox, uy - oy);
      // Hidden by a clip when hardly any of it shows (a glyph cut part way, as some sheets' table cells do, still reads).
      const [l, t, r, b] = g.clip;
      const shown = Math.min(r, Math.max(ox, ex)) - Math.max(l, Math.min(ox, ex));
      const [top, bottom] = [oy - 0.7 * height, oy];
      if (shown < 0.2 * Math.max(0.1, Math.abs(ex - ox)) || Math.min(b, bottom) - Math.max(t, top) < 0.1 * height) continue;
      const pieces = Array.from(text);
      const step = (ex - ox) / pieces.length;
      pieces.forEach((c, k) => chars.push({ c: /\s/.test(c) ? ' ' : c, x0: ox + k * step, x1: ox + (k + 1) * step, y: oy, size: height, mark: '' }));
    }
    tx += x * hScale;
  };

  ops.fnArray.forEach((fn, i) => {
    const args = ops.argsArray[i] as unknown[];
    if (fn === OPS.save) stack.push({ ...g, font: { ...g.font } });
    else if (fn === OPS.restore) g = stack.pop() ?? g;
    else if (fn === OPS.transform) g.ctm = compose(g.ctm, args as number[]);
    else if (fn === OPS.setLineWidth) g.lineWidth = Number(args?.[0]) || 0;
    else if (fn === OPS.setGState) {
      for (const [key, value] of (args?.[0] as [string, unknown][] | undefined) ?? []) if (key === 'LW') g.lineWidth = Number(value) || 0;
    } else if (fn === OPS.clip || fn === OPS.eoClip) clipNext = true;
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push({ ...g, font: { ...g.font } });
      if (Array.isArray(args?.[0]) || ArrayBuffer.isView(args?.[0])) g.ctm = compose(g.ctm, Array.from(args[0] as ArrayLike<number>));
      const box = args?.[1] as ArrayLike<number> | null | undefined;
      if (box && box.length === 4) clipTo(box[0], box[1], box[2], box[3]);
    } else if (fn === OPS.paintFormXObjectEnd) g = stack.pop() ?? g;
    else if (fn === OPS.beginText) {
      tm = IDENTITY;
      tx = ty = lx = ly = 0;
    } else if (fn === OPS.setTextMatrix) {
      tm = Array.from(args[0] as ArrayLike<number>) as Matrix;
      tx = ty = lx = ly = 0;
    } else if (fn === OPS.moveText) moveText(Number(args[0]), Number(args[1]));
    else if (fn === OPS.setLeadingMoveText) {
      g.leading = Number(args[1]);
      moveText(Number(args[0]), Number(args[1]));
    } else if (fn === OPS.setLeading) g.leading = -Number(args[0]);
    else if (fn === OPS.nextLine) moveText(0, g.leading);
    else if (fn === OPS.setFont) {
      const size = Number(args[1]) || 0;
      const f = fontOf(String(args[0]));
      g.font = { size: Math.abs(size), dir: size < 0 ? -1 : 1, matrix: f.matrix ?? [0.001, 0, 0, 0.001, 0, 0], music: MUSIC_FONT.test(f.name) };
    } else if (fn === OPS.setCharSpacing) g.charSpacing = Number(args[0]) || 0;
    else if (fn === OPS.setWordSpacing) g.wordSpacing = Number(args[0]) || 0;
    else if (fn === OPS.setHScale) g.hScale = (Number(args[0]) || 100) / 100;
    else if (fn === OPS.setTextRise) g.rise = Number(args[0]) || 0;
    else if (fn === OPS.setTextRenderingMode) g.invisible = (Number(args[0]) & 3) === 3;
    else if (fn === OPS.showText) show((args[0] as (PdfGlyph | number)[]) ?? []);
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageMaskXObject || fn === OPS.paintJpegXObject) {
      // A picture fills the unit square, mapped onto the page by the current matrix.
      const corners = [apply(g.ctm, 0, 0), apply(g.ctm, 1, 0), apply(g.ctm, 0, 1), apply(g.ctm, 1, 1)].map(([px, py]) => at(px, py));
      const xs = corners.map((c) => Math.min(vp.width, Math.max(0, c[0])));
      const ys = corners.map((c) => Math.min(vp.height, Math.max(0, c[1])));
      pictured = Math.max(pictured, ((Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys))) / (vp.width * vp.height));
    } else if (fn === OPS.constructPath) {
      const paint = args[0] as number;
      const data = (args[1] as ArrayLike<number>[] | undefined)?.[0];
      const box = args[2] as ArrayLike<number> | null | undefined;
      if (clipNext) {
        clipNext = false;
        if (box && box.length === 4 && Number.isFinite(box[0])) clipTo(box[0], box[1], box[2], box[3]);
      }
      const isFill = fills.has(paint);
      const isStroke = strokes.has(paint);
      if ((!isFill && !isStroke) || !data) return; // a clip, not a drawing
      for (const poly of subpaths(data)) {
        const pts = poly.map(([px, py]) => at(...apply(g.ctm, px, py)));
        if (isStroke || paint === OPS.fillStroke || paint === OPS.eoFillStroke) {
          for (let k = 1; k < pts.length; k++) {
            const [p, q] = [pts[k - 1], pts[k]];
            if (Math.abs(p[0] - q[0]) < 1 && Math.abs(p[1] - q[1]) > 4) segs.push([(p[0] + q[0]) / 2, Math.min(p[1], q[1]), Math.max(p[1], q[1]), g.lineWidth * scale()]);
            else if (Math.abs(p[1] - q[1]) < 1 && Math.abs(p[0] - q[0]) > long) across.push((p[1] + q[1]) / 2);
            else if (Math.abs(p[1] - q[1]) < 1 && Math.abs(p[0] - q[0]) > 2) unders.push([Math.min(p[0], q[0]), Math.max(p[0], q[0]), (p[1] + q[1]) / 2]);
          }
        }
        if (isFill) {
          // A filled thin box is a drawn line.
          const xs = pts.map((p) => p[0]);
          const ys = pts.map((p) => p[1]);
          const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
          if (x1 - x0 < 2.5 && y1 - y0 > 4) segs.push([(x0 + x1) / 2, y0, y1, x1 - x0]);
          else if (y1 - y0 < 2.5 && x1 - x0 > long) across.push((y0 + y1) / 2);
          else if (y1 - y0 < 2.5 && x1 - x0 > 2) unders.push([x0, x1, (y0 + y1) / 2]);
        }
      }
    }
  });

  const result = { width: vp.width, height: vp.height, segs, across: across.sort((a, b) => a - b), unders, pictured };
  if (chars.some((c) => c.c !== ' ') || music) return { ...result, chars, music };
  return { ...result, ...(await textItems(page, at, fontOf)) };
}

/** The page's characters from pdf.js's text content, each run of text split evenly (when the drawing operations gave none). */
async function textItems(page: PdfJsPage, at: (x: number, y: number) => [number, number], fontOf: (id: string) => { name: string }) {
  const content = await page.getTextContent({ disableNormalization: true });
  const chars: PdfChar[] = [];
  let music = 0;
  for (const raw of content.items) {
    const it = raw as PdfTextItem;
    if (typeof it.str !== 'string' || !it.str) continue;
    const t = it.transform;
    const [x, y] = at(t[4], t[5]);
    const [ax, ay] = at(t[4] + t[0], t[5] + t[1]);
    const len = Math.hypot(ax - x, ay - y);
    if (!len || Math.abs(ay - y) > 0.1 * len) continue; // sideways text (labels down the margin)
    const glyphs = Array.from(it.str);
    if (MUSIC_FONT.test(fontOf(it.fontName).name) && !glyphs.every((g) => MUSIC_SIGNS.includes(g))) {
      music += glyphs.length;
      continue;
    }
    const size = Math.hypot(t[2], t[3]);
    const step = it.width / glyphs.length;
    glyphs.forEach((g, i) => chars.push({ c: /\s/.test(g) ? ' ' : g, x0: x + i * step, x1: x + (i + 1) * step, y, size, mark: '' }));
  }
  return { chars, music };
}

/** A path's pieces as lists of points (pdf.js 5's path data: 0 move, 1 line, 2 curve, 3 quadratic curve, 4 close). */
function subpaths(data: ArrayLike<number>): [number, number][][] {
  const out: [number, number][][] = [];
  let cur: [number, number][] = [];
  for (let i = 0; i < data.length; ) {
    const op = data[i++];
    if (op === 0) {
      if (cur.length) out.push(cur);
      cur = [[data[i], data[i + 1]]];
      i += 2;
    } else if (op === 1) {
      cur.push([data[i], data[i + 1]]);
      i += 2;
    } else if (op === 2) {
      cur.push([data[i + 4], data[i + 5]]);
      i += 6;
    } else if (op === 3) {
      cur.push([data[i + 2], data[i + 3]]);
      i += 4;
    } else if (op === 4) {
      if (cur.length) cur.push(cur[0]);
    } else break; // something unexpected: stop rather than misread
  }
  if (cur.length) out.push(cur);
  return out;
}

/* ---------- Reading the text ---------- */

const NOTE = "(?:de|re|fe|se|le|ra|ma|lo|ta|ba|d|r|m|f|s|l|t)(?:'{1,2}|[12])?";
const RAISED: Record<string, string> = { '¹': "'", '²': "''" };
const LOWERED: Record<string, string> = { '₁': '1', '₂': '2' };
const MARKISH = new Set(['1', '2', '|', 'l', 'I', "'", '’', 'ʼ']);
/** Box-drawing and other vertical bars some typists use for "|". (The click letter "ǀ" is handled in `toAbu`.) */
const LOOKALIKES: Readonly<Record<string, string>> = { '│': '|', '┃': '|', '∣': '|', '｜': '|' };
/** A small letter, as notes are (a capital beside the music is a part's name, which takes no octave mark). */
const isSmallLetter = (c: string) => c !== c.toUpperCase();

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Rows by baseline, each sorted left to right, with its baseline and type
 * size. Rows are made from the visible characters; each space then joins
 * the row it sits on (spaces can be set tiny, between two rows).
 */
function cluster(chars: PdfChar[]): { rows: PdfChar[][]; base: number[]; size: number[] } {
  let rows: PdfChar[][] = [];
  let cur: PdfChar[] = [];
  for (const c of chars.filter((ch) => ch.c !== ' ').sort((a, b) => a.y - b.y)) {
    if (cur.length && c.y - cur[cur.length - 1].y > 0.3 * Math.min(c.size, cur[cur.length - 1].size)) {
      rows.push(cur);
      cur = [];
    }
    cur.push(c);
  }
  if (cur.length) rows.push(cur);
  const base = rows.map((r) => median(r.map((c) => c.y)));
  const size = rows.map((r) => median(r.map((c) => c.size)));
  for (const c of chars) {
    if (c.c !== ' ' || !rows.length) continue;
    let best = 0;
    for (let k = 1; k < rows.length; k++) if (Math.abs(base[k] - c.y) < Math.abs(base[best] - c.y)) best = k;
    if (Math.abs(base[best] - c.y) <= 0.5 * size[best]) rows[best].push(c);
  }
  rows = rows.map((r) => [...r].sort((a, b) => a.x0 - b.x0));
  return { rows, base, size };
}

const SOLFA_CHARS = new RegExp(`${NOTE}|[|¦┆:.,\\-–—/x!ǀ]`, 'g');
const NOTES = new RegExp(NOTE, 'g');

/**
 * Whether a row's text is sol-fa: almost all notes and marks, with at least
 * two notes or holds; or a part resting the whole line (only beat marks).
 */
export function isSolfa(text: string): boolean {
  const t = text.replace(/ /g, '');
  if (!t) return false;
  const colons = t.match(/:/g)?.length ?? 0;
  if (/^[:|¦┆/]+$/.test(t) && colons >= 2) return true;
  const rest = t.replace(SOLFA_CHARS, '');
  return (t.length - rest.length) / t.length > 0.85 && ((t.match(NOTES)?.length ?? 0) + (t.match(/-/g)?.length ?? 0) >= 2 || colons >= 3);
}

/**
 * Finds the rows, then octave marks: small figures or ticks just after a note
 * in a row of notes. Works on copies, so the page's characters can be read again.
 */
export function rowsOf(input: PdfChar[]) {
  if (!input.some((c) => c.c !== ' ')) return { rows: [] as PdfChar[][], base: [] as number[], size: [] as number[] };
  const chars = input.map((c) => ({ ...c, c: LOOKALIKES[c.c] ?? c.c }));
  const letters = chars.filter((c) => isSmallLetter(c.c));
  const near = (m: PdfChar, n: PdfChar) => m.x0 - n.x1 >= -1.5 && m.x0 - n.x1 < 0.5 * n.size && Math.abs(n.y - m.y) < 0.8 * n.size;
  // A small figure or tick right after a bigger letter (judged against that letter, not the page: some
  // sheets set their words smaller than their notes).
  const isCand = (m: PdfChar) => m.c in RAISED || m.c in LOWERED || (MARKISH.has(m.c) && letters.some((n) => m.size < 0.85 * n.size && near(m, n)));
  const cands = chars.filter(isCand);
  const others = chars.filter((c) => !isCand(c));
  const notes = cluster(others)
    .rows.filter((r) => isSolfa(r.map((c) => c.c).join('')))
    .flatMap((r) => r.filter((c) => isSmallLetter(c.c)));
  const leftovers: PdfChar[] = [];
  // A note with a mark reaches to the mark's right edge, so no gap is left where the mark was.
  const reach = new Map<PdfChar, number>();
  for (const m of cands) {
    const uni = m.c in RAISED || m.c in LOWERED;
    const close = notes.filter((n) => near(m, n) && (uni || m.size < 0.85 * n.size));
    if (!close.length) {
      leftovers.push(m);
      continue;
    }
    const note = close.reduce((a, b) => {
      const ka = [Math.abs(a.y - m.y), m.x0 - a.x1];
      const kb = [Math.abs(b.y - m.y), m.x0 - b.x1];
      return kb[0] < ka[0] || (kb[0] === ka[0] && kb[1] < ka[1]) ? b : a;
    });
    if (uni) note.mark += RAISED[m.c] ?? LOWERED[m.c];
    else {
      const two = m.c === '2';
      const up = m.y < note.y - 0.12 * note.size;
      note.mark += up ? (two ? "''" : "'") : two ? '2' : '1';
    }
    reach.set(note, Math.max(reach.get(note) ?? note.x1, m.x1));
  }
  for (const [note, x1] of reach) note.x1 = x1;
  const all = [...others, ...leftovers];
  const bridged = bridgesOf(all, notes);
  return cluster(all.filter((c) => !bridged.has(c)));
}

const SYLLABLE = /^(?:de|re|fe|se|le|ra|ma|lo|ta|ba|d|r|m|f|s|l|t)$/;

/**
 * Bridge notes, where the key changes: a note printed small and raised just
 * before a note in a row of notes is that note's name in the old key (ˢd, ᵈ'f).
 * Sets the note's `pre` ("s=") and gives the characters it took.
 */
function bridgesOf(chars: PdfChar[], notes: PdfChar[]): Set<PdfChar> {
  const used = new Set<PdfChar>();
  const ink = chars.filter((c) => c.c !== ' ');
  for (const n of notes) {
    const N = n.size;
    // Only before a note's first letter (not between the letters of "ta").
    if (ink.some((g) => g !== n && isSmallLetter(g.c) && g.size >= 0.75 * N && Math.abs(g.y - n.y) < 0.3 * N && g.x1 <= n.x0 + 0.5 && n.x0 - g.x1 < 0.25 * N)) continue;
    const last = ink
      .filter((g) => !used.has(g) && g !== n && g.size < 0.75 * N && g.size > 0.35 * N && g.x1 <= n.x0 + 0.15 * N && n.x0 - g.x1 < 0.5 * N && g.y < n.y - 0.12 * N && g.y > n.y - 0.9 * N)
      .sort((a, b) => b.x1 - a.x1)[0];
    if (!last) continue;
    // The small note, read leftwards: its letters and any octave marks, set tight together.
    const group = [last];
    for (;;) {
      const head = group[0];
      const before = ink.filter((g) => g !== head && g.x1 <= head.x0 + 0.5 && head.x0 - g.x1 < 0.35 * head.size && Math.abs(g.y - head.y) < 0.35 * head.size && g.size < 0.75 * N).sort((a, b) => b.x1 - a.x1)[0];
      if (!before || group.length >= 4) break;
      group.unshift(before);
    }
    const text = group.map((g) => g.c).join('');
    const syllable = [text.slice(0, 2), text.slice(0, 1)].find((t) => SYLLABLE.test(t));
    if (!syllable) continue;
    // What follows is its octave marks: ticks and raised figures go up; figures, and the "l" some fonts draw
    // for one, go down unless set raised.
    const first = group[0];
    let marks = '';
    for (const g of group.slice(syllable.length)) {
      const up = g.y < first.y - 0.12 * first.size;
      if ("'’ʼ¹".includes(g.c)) marks += "'";
      else if (g.c === '²') marks += "''";
      else if (g.c === '₁') marks += '1';
      else if (g.c === '₂') marks += '2';
      else if ('1lI'.includes(g.c)) marks += up ? "'" : '1';
      else if (g.c === '2') marks += up ? "''" : '2';
      else marks += '?';
    }
    if (!/^(?:'{0,2}|[12])$/.test(marks)) continue;
    n.pre = `${syllable}${marks}=`;
    for (const g of group) used.add(g);
  }
  return used;
}

// A drawn line goes through a row when it reaches from the row's letters (some
// sheets start their bar lines a little below the tops of the top row's letters)
// to at least halfway down them (some stop just above a row of dots and colons).
const crosses = ([, top, bottom]: Seg, y: number, main: number) => top <= y - 0.4 * main && bottom >= y - 0.5 * main;

/** A drawn line through a row of notes: a bar line ("¦"), or a medium accent ("┆", a short line inside a bar). */
type Drawn = [number, number, number, '¦' | '┆'];

/** The row as typed, with drawn lines through it as "¦" (or "┆") and gaps as spaces. */
/** Something placed along a row: left and right edges, and its text (a character, or a drawn line as "¦" or "┆"). */
type Item = [number, number, string];

/** A row's characters and the drawn lines through it, left to right. */
function rowItems(row: PdfChar[], y: number, main: number, drawn: Drawn[]): Item[] {
  // Some sheets type their bar lines tall and their half-bar lines as tall as the notes: in a row
  // with a tall "|", the tall ones are bar lines and the rest half-bars (a tiny one is an octave mark).
  const tall = (c: PdfChar) => c.c === '|' && c.size >= 1.35 * main;
  const sized = row.some(tall);
  const text = (c: PdfChar) => (sized && c.c === '|' && c.size >= 0.75 * main ? (tall(c) ? '¦' : '┆') : (c.pre ?? '') + c.c + c.mark);
  const items: Item[] = row.map((c) => [c.x0, c.x1, text(c)]);
  for (const s of drawn) if (crosses([s[0], s[1], s[2]], y, main)) items.push([s[0] - 0.01, s[0] + 0.01, s[3]]);
  // By the middle of each character: a line drawn right at a letter's left edge comes before it.
  return items.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
}

function rowText(row: PdfChar[], y: number, main: number, drawn: Drawn[]): string {
  return itemsText(rowItems(row, y, main, drawn), main);
}

/** The row's items as text, with spaces where the gaps are. */
function itemsText(items: Item[], main: number): string {
  let out = '';
  let prev: number | null = null;
  let lastBar: number | null = null;
  for (const [x0, x1, s] of items) {
    if (s === '¦' || s === '┆') {
      if (lastBar !== null && x0 - lastBar < 4) continue; // a double line
      lastBar = x0;
    }
    if (s === ' ') {
      if (!out.endsWith(' ')) out += ' ';
      continue;
    }
    if (prev !== null && x0 - prev > 0.28 * main && !out.endsWith(' ')) out += ' ';
    out += s;
    prev = x1;
  }
  return out.trim();
}

/** Marks a bar a part rests through with nothing printed; `withRests` fills it in. */
const REST = '∅';

/**
 * A line's rows of notes with their bar lines lined up by where they sit on
 * the page: where at least two parts have a bar line at the same place (a
 * column), a part with notes running across it gets one, and a part with
 * nothing printed between two columns where others have notes rests there
 * (sheets print a resting bar as nothing). Only when the parts' bar lines do
 * line up; otherwise null, as when nothing changes. `isBar` says which items
 * are bar lines in each row.
 */
function alignBars(rows: Item[][], isBar: ((s: string) => boolean)[], main: number): Item[][] | null {
  if (rows.length < 2) return null;
  const mid = (it: Item) => (it[0] + it[1]) / 2;
  const ink = rows.map((items, r) => items.filter((it) => it[2].trim() && !isBar[r](it[2]) && it[2] !== '┆'));
  const bars = rows.map((items, r) => items.filter((it) => isBar[r](it[2])).map(mid));
  const tol = 0.6 * main;
  // Bar lines at the same place in different rows make a column.
  const all = bars.flatMap((xs, r) => xs.map((x) => ({ x, r }))).sort((a, b) => a.x - b.x);
  const groups: { x: number; rows: Set<number> }[] = [];
  for (const b of all) {
    const g = groups[groups.length - 1];
    if (g && b.x - g.x <= tol) {
      g.x = (g.x * g.rows.size + b.x) / (g.rows.size + 1);
      g.rows.add(b.r);
    } else groups.push({ x: b.x, rows: new Set([b.r]) });
  }
  const columns = groups.filter((g) => g.rows.size >= Math.max(2, Math.ceil(rows.length / 2))).map((g) => g.x);
  if (columns.length < 2) return null;
  const onColumn = (x: number) => columns.some((c) => Math.abs(c - x) <= tol);
  // Only where the parts' bar lines line up: almost all of each row's bar lines are on a column.
  if (bars.some((xs) => xs.filter(onColumn).length < 0.8 * xs.length)) return null;
  let changed = false;
  const out = rows.map((items, r) => {
    const own = ink[r];
    if (!own.length) return items;
    const added: Item[] = [];
    const first = mid(own[0]);
    const last = mid(own[own.length - 1]);
    for (const c of columns) {
      if (bars[r].some((x) => Math.abs(x - c) <= tol) || c > last) continue;
      // A bar line where the part has notes running across a column (never through a character).
      if (c < first || !own.some((it) => it[0] < c - 0.5 && it[1] > c + 0.5)) added.push([c - 0.01, c + 0.01, '¦']);
    }
    const lines = [...bars[r], ...added.map(mid)].sort((a, b) => a - b);
    // A bar with nothing printed for this part, where other parts have notes, is a rest; but only before
    // some of its own notes (a row that simply stops may have lost its notes to another row: left to check).
    lines.forEach((x, k) => {
      const from = k ? lines[k - 1] : -Infinity;
      const inBar = (list: Item[]) => list.some((it) => mid(it) > from && mid(it) < x);
      if (x < last && !inBar(own) && ink.some((other, o) => o !== r && inBar(other))) added.push([x - 0.4, x - 0.3, REST]);
    });
    // Never more rests than bars it has notes in: a row with a bar or two of notes is more likely a stray line.
    const rests = added.filter((it) => it[2] === REST).length;
    const sung = [...lines, Infinity].filter((x, k) => own.some((it) => mid(it) > (k ? lines[k - 1] : -Infinity) && mid(it) < x)).length;
    if (rests > sung) return items;
    if (!added.length) return items;
    changed = true;
    // A row's own bar lines all count as bar lines here, written as "¦".
    return [...items.map((it): Item => (isBar[r](it[2]) ? [it[0], it[1], '¦'] : it)), ...added].sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
  });
  return changed ? out : null;
}

/** Each rest marked by `alignBars` as a bar of rests as long as the other parts' bar there. */
function withRests(texts: string[]): string[] {
  const bars = texts.map((t) => t.split('|'));
  return bars.map((row) =>
    row
      .map((bar, j) => {
        if (bar.trim() !== REST) return bar;
        const counts = bars.map((b) => b[j]).filter((b) => b !== undefined && b.trim() && b.trim() !== REST).map((b) => b.split(/[:/]/).length);
        const beats = counts.sort((a, b) => counts.filter((c) => c === b).length - counts.filter((c) => c === a).length)[0] ?? 1;
        return beats <= 1 ? ' x ' : ` ${Array.from({ length: beats }, () => '').join(' : ')} `;
      })
      .join('|'),
  );
}

const DASHES: Record<string, string> = { '–': '-', '—': '-', '−': '-', '‒': '-', '’': "'", 'ʼ': "'" };
const DYNAMICS = /(^|[^a-z'])(mf|mp|pp|ff|fff|ppp|p|sfz|cresc\.?|dim\.?|rit\.?|rall\.?|accel\.?)(?![a-z])/g;

const DYNAMIC_ONLY = /^(?:p{1,3}|mp|mf|f{1,3}|sfz?|fz|fp|cresc\.?|dim\.?|decresc\.?|rit\.?|rall\.?|accel\.?)$/;
/** Whether a row has nothing but dynamics in it ("mf", "p   cresc."), printed between the parts' rows: neither notes nor words. */
export function dynamicsOnly(text: string): boolean {
  const tokens = text.split(/\s+/).filter(Boolean);
  // A lone "f" (or "f f") may be a fah: left as it was.
  return tokens.length > 0 && tokens.every((t) => DYNAMIC_ONLY.test(t)) && tokens.some((t) => t !== 'f');
}

/**
 * Repeats and jumps as sheets print them: "D.S.", "D.C. al Fine", "Dal Segno", "Da Capo al Coda", "To Coda",
 * "Fine", "Coda", the segno and coda signs, and the stand-ins typists use for them ("§" or "$", "⊕"). "D.S." and
 * "D.C." only in capitals, as printed: "d.s." is two notes.
 */
const JUMP_TEXT = new RegExp(
  String.raw`(?:D\.\s?S\.?|D\.\s?C\.?|[Dd]al\s+[Ss]egno|[Dd]a\s+[Cc]apo)(?:\s+[Aa]l\s+(?:[Ff]ine|FINE|[Cc]oda|CODA))?|\b(?:[Tt]o|TO)\s+(?:[Cc]oda|CODA)(?:\s*[𝄌⊕\uE048])?|\b(?:Fine|FINE|Coda|CODA)\b|[𝄋𝄌§$⊕\uE047\uE048]`,
  'gu',
);

/** A row with nothing but repeats and jumps on it ("D.C. al Fine", "𝄋", "Fine"), each with where it's printed; null if it has anything else. */
function jumpsRow(row: PdfChar[], main: number): { mark: string; x0: number; x1: number }[] | null {
  let text = '';
  const at: (PdfChar | null)[] = [];
  let prev: PdfChar | null = null;
  for (const c of row) {
    if (c.c === ' ' || (prev && c.x0 - prev.x1 > 0.28 * main)) {
      if (text && !text.endsWith(' ')) {
        text += ' ';
        at.push(null);
      }
      if (c.c === ' ') continue;
    }
    for (let u = 0; u < c.c.length; u++) at.push(c);
    text += c.c;
    prev = c;
  }
  const found = [...text.matchAll(JUMP_TEXT)];
  if (!found.length || /[A-Za-z0-9]/.test(text.replace(JUMP_TEXT, ' '))) return null;
  return found.flatMap((m) => {
    const mark = repeatMark(m[0]);
    const first = at[m.index ?? 0];
    const last = at[(m.index ?? 0) + m[0].length - 1];
    return mark && first && last ? [{ mark, x0: first.x0, x1: last.x1 }] : [];
  });
}

/**
 * A line's top row of notes with the repeats and jumps printed on a row of their own over or under the line put in
 * as stand-ins where they're printed: a sign (`segno`, `coda`) before the first note at or after it, a jump or an
 * end (`D.C. al Fine`, `Fine`) before the first bar line at or after its middle (the end of its bar). `marks`
 * says which stand-in is which (`\uE020` is the first).
 */
function withJumps(items: Item[], row: PdfChar[], main: number, jumps: { mark: string; x0: number; x1: number }[], isBar: (s: string) => boolean): { items: Item[]; marks: string[] } {
  const notes = row.filter(noteStart);
  const end = (items[items.length - 1]?.[1] ?? 0) + main;
  const added: Item[] = jumps.map((j, k) => {
    const code = String.fromCharCode(0xe020 + k);
    const x = isSign(j.mark)
      ? (notes.find((c) => (c.x0 + c.x1) / 2 >= j.x0 - 0.3 * main)?.x0 ?? end)
      : (items.find((it) => isBar(it[2]) && it[0] >= (j.x0 + j.x1) / 2 - 0.5 * main)?.[0] ?? end);
    return [x - 0.03, x - 0.025, code];
  });
  return { items: [...items, ...added].sort((a, b) => a[0] + a[1] - (b[0] + b[1])), marks: jumps.map((j) => j.mark) };
}

/** A marking in braces, with nothing in it that could pass for a beat mark, a bar line, a bridge note or a slur (`♩ = 70` is `♩ 70`). */
const markOf = (text: string) => `{${text.replace(/[|:/=¦┆{}()]/g, ' ').replace(/\s+/g, ' ').trim()}}`;

/** Labels printed among the notes ("CH", "Refrain", "Bars", a part's letter): never notes, which are small letters. */
const LABELS = /(^|[\s|:/¦┆])(?:CHR?|CHORUS|Chorus|VERSE|Verse|REFRAIN|Refrain|Ref\.|SOLO|Tutti|TUTTI|ALL|Unison|UNISON|Bars|bars|Organ|organ|Interlude|interlude|Intro|INTRO|[SATB][12]?)(?:\.|:)?(?=[\s|:/¦┆]|$)/g;

/** A run of letters that sol-fa syllables can make ("rm", "d't"): anything else in a row of notes is a word. */
const NOTE_RUN = new RegExp(`^(?:${NOTE})+$`);

/** A row of notes as typed, in SolfaScores' format. */
export function toAbu(text: string, drawnBars: boolean): string {
  let t = text.replace(/[–—−‒’ʼ]/g, (c) => DASHES[c]);
  // The click letter "ǀ" right after a note is a low octave mark ("sǀ" is s1); on its own, a bar line.
  t = t.replace(/([a-z])ǀ/g, (_, n: string) => `${n}1`).replace(/ǀ/g, '|');
  // A part's name printed before its row ("S", "S1", "Alto:", "Ten."), in capitals: a small "s" is a note.
  t = t.replace(/^\s*(?:¦\s*)?(?:Solo|Soprano|Sop|Alto|Tenor|Ten|Bass|[SATB][12]?)\b[.:]?\s*/, '');
  t = t.replace(/\|/g, drawnBars ? '/' : '|').replace(/¦/g, '|').replace(/┆/g, '/');
  // Repeats and jumps typed among the notes ("D.C. al Fine", "Fine", a segno sign): in braces, as SolfaScores spells
  // them, their spaces held by word joiners until the end so the words among the notes ("al") aren't taken out.
  t = t.replace(JUMP_TEXT, (m) => ` {${(repeatMark(m) ?? m).replace(/ /g, '\u2060')}} `);
  t = t.replace(/\.{2,}/g, '.').replace(/,{2,}/g, ','); // a dot or comma printed several times over
  // A slur closes after its last note's octave mark ("d)'" is d', "t)1" is t1).
  t = t.replace(/\)(?:\s*(['’ʼ]+|,)|([12]))(?=[\s:./|)]|$)/g, (_, mark = '', low = '') => `${mark}${low})`);
  t = t.replace(/\s+'/g, "'"); // "d '" is d'
  t = t.replace(/([a-z]),(?=[\s:./|)]|$)/g, (_, n: string) => `${n}1`); // "t," (a comma after a note, not before one) is the low t1
  // Dynamics and tempo changes typed among the notes are kept, in braces before the note after them ("mf r" is {mf}r).
  t = t.replace(DYNAMICS, (_, pre: string, dyn: string) => `${pre} ${markOf(dyn.replace(/\.$/, ''))}`);
  t = t.replace(LABELS, '$1 '); // "CH", "Verse", a part's letter: never notes, which are small letters
  // Words printed among the notes ("4 bars for organ"): letters no sol-fa syllables make.
  t = t.replace(/(^|[\s|:/])([A-Za-z']{2,})(?=[\s|:/]|$)/g, (m, pre: string, w: string) => (NOTE_RUN.test(w) ? m : `${pre} `));
  t = t.replace(/(^|[^\w'])\d+(?![\w'])/g, '$1 '); // bar numbers
  t = t.replace(/-{2,}/g, '-');
  t = t.replace(/\b([dfrlstm])\s+([ae])\b/g, '$1$2'); // "t a" spaced out is ta
  t = t.replace(/\b([a-z]{1,2})11(?![\d'])/g, (_, n: string) => `${n}2`); // two low marks: two octaves down
  t = t.replace(/\s*\|\s*/g, ' | ').replace(/\s*\/\s*/g, ' / ').trim();
  // A jump or an end typed just after a bar line goes with the bar it ends ("d :- | Fine |" is "d :- {Fine} |").
  t = t.replace(/\|\s*(\{(?:D\.[SC]\.[^{}]*|Fine|to\u2060coda)\})\s*(?=\||$)/g, '$1 ');
  t = t.replace(/\}\s+(?=[a-z])/g, '}'); // a mark goes just before its note
  t = t.replace(/\(((?:\s|\{[^{}]*\})*)\)/g, '$1'); // a slur around no note (an underlined "mf") goes
  t = t.replace(/^(\|\s*)+/, ''); // double borders at the start
  t = t.replace(/(\|\s*)+$/, '').trim().replace(/\u2060/g, ' ').replace(/ {2,}/g, ' ');
  return t ? `${t} |` : t;
}

const KEY = /(?:doh\s*(?:is|=|–|-|:)?|key\s*(?:of|:|=)?)\s*([A-G])\s*(♭|♯|#|b(?![a-z])|flat|sharp)?/i;
const TIME = /(\d{1,2})\s*\/\s*(\d{1,2})/;
const SUPERSUB: Record<string, string> = Object.fromEntries([...'⁰¹²³⁴⁵⁶⁷⁸⁹'].map((c, i) => [c, String(i)]).concat([...'₀₁₂₃₄₅₆₇₈₉'].map((c, i) => [c, String(i)])));

/** A metronome mark as printed: "M. 70", "M.M. 70", "MM = 70", "M = 70", "♩ = 70". */
const METRONOME = String.raw`(?:\bM\.\s*M\.?|\bMM\b\.?|\bM\.|\bM(?=\s*=)|♩|𝅘𝅥)\s*=?\s*\d{2,3}(?!\d)`;
const TEMPO_NAMES = Object.keys(TEMPO_WORDS).join('|');
const TEMPO_WORD = new RegExp(String.raw`\b(?:${TEMPO_NAMES})\b`, 'i');
/** A tempo word SolfaScores knows the speed of (and a second, "Allegro moderato"), with a metronome mark after it or not; or the mark alone. */
const TEMPO_PRINTED = new RegExp(String.raw`\b(?:${TEMPO_NAMES})\b(?:\s+(?:${TEMPO_NAMES})\b)?(?:[\s.,;:(–—-]{0,4}${METRONOME})?|${METRONOME}`, 'gi');

/**
 * Whether a text, capitalised as printed, is a direction ("Maestoso", "Slowly", "With feeling": words with no
 * metronome mark, whatever speed SolfaScores plays them at), not one about who sings.
 */
const isDirection = (text: string) => {
  const kind = readExpression(text)?.kind;
  // A tempo in English words ("Slowly"); an Italian tempo word is found as a tempo (TEMPO_PRINTED), and only that way.
  const english = kind === 'tempo' && !/\d/.test(text) && !TEMPO_WORD.test(text);
  return /^[A-Z]/.test(text) && (kind === 'direction' || english) && !/^(?:tutti|solo|unison|unis|hum|humming|molto|poco)\.?$/i.test(text);
};

/**
 * A tempo printed in a line of text, as printed ("Andante. M. 70", "Larghetto, M. 79", "♩ = 72", "Maestoso
 * M. 80"), or "". A tempo word is printed with a capital (a small one is running text), and "Grave" only with a
 * metronome mark or on its own (a title's "The Empty Grave" isn't one). With `directions`, a line that's only a
 * direction with no set speed is one too, as printed ("Maestoso", "Slowly", "With feeling": owner's request, 21
 * November 2026), kept as words (not from a title, which could be one).
 */
export function tempoPrinted(text: string, directions = true): string {
  for (const m of text.matchAll(TEMPO_PRINTED)) {
    const t = m[0];
    if (/^[a-z]/.test(t)) continue;
    const metronome = new RegExp(METRONOME, 'i').test(t);
    if (!metronome && /^grave$/i.test(t) && /[A-Za-z]/.test(text.replace(t, ''))) continue;
    let out = t.replace(/[\s.,;:(–—-]+$/, '');
    if (out.includes('(') && !out.includes(')')) out += ')';
    // A direction printed before the metronome mark is part of it ("Maestoso M. 80").
    const before = text.slice(0, m.index).trim().replace(/[\s.,;:(–—-]+$/, '');
    if (metronome && before && isDirection(before)) return `${before}${text.slice(text.indexOf(before) + before.length, m.index)}${out}`.replace(/\s+/g, ' ');
    return out;
  }
  const line = text.trim().replace(/[\s,;:]+$/, '');
  return directions && line.length <= 30 && isDirection(line) ? line : '';
}

/** The key ("Doh is G", "Key Eb"), time ("Time 3/4") and tempo ("Andante. M. 70") printed in a sheet's heading. */
export function headerInfo(lines: string[]): { key: string; time: string; tempo: string } {
  const text = lines.join(' ').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉]/g, (c) => SUPERSUB[c]);
  let key = '';
  const k = text.match(KEY);
  if (k) {
    const acc = (k[2] ?? '').toLowerCase();
    key = k[1].toUpperCase() + (['♭', 'b', 'flat'].includes(acc) ? 'b' : ['♯', '#', 'sharp'].includes(acc) ? '#' : '');
  }
  const w = text.search(/time/i);
  const m = (w >= 0 ? text.slice(w + 4) : text).match(TIME);
  const time = m && ['2', '4', '8', '16'].includes(m[2]) ? `${m[1]}/${m[2]}` : '';
  // A title alone ("Joyfully"?) is no direction to play by.
  const title = lines.find((h) => /[A-Za-z]{3}/.test(h));
  const tempo = lines.map((l) => tempoPrinted(l, l !== title)).find(Boolean) ?? '';
  return { key, time, tempo };
}

interface System {
  /** Each row: notes ("n") or words ("w"), its text, and for notes, the text with its bar lines lined up with the other parts' (when that differs). */
  rows: ['n' | 'w', string, string?][];
  ys: number[];
  main: number;
  page: number;
  x0: number;
  x1: number;
  /** A new key printed above it (after the heading): the key, and where along the line it's printed. */
  key?: { name: string; x: number };
  /** A tempo printed above it (after the heading), as printed: "Allegro", "M. 120". */
  tempo?: string;
  /** The section a label printed above it or at its start names ("Chorus", "Verse 2"). */
  section?: string;
}

/**
 * A tempo printed on a row of its own after the heading ("Allegro", "Andante. M. 70"), perhaps with a new key:
 * the tempo, or "" when the row has words as well ("Chorus, Allegro" is left as it was).
 */
function tempoRow(text: string): string {
  const tempo = tempoPrinted(text);
  if (!tempo) return '';
  return /[A-Za-z]{2,}/.test(text.replace(tempo, ' ').replace(NEW_KEY, ' ')) ? '' : tempo;
}

/**
 * A key printed partway through a song, on a row of its own or with bar numbers and the like: "Key E", "Doh is
 * G", "KEY B b", "Doh is E flat" (owner's request, 20 November 2026; 13 of the 81 typed sample sheets print
 * one after the heading, several of them books of songs). The letter is a capital and nothing but its sharp or
 * flat follows it, so words don't pass for one. The key's name ("E♭") and where its first letter is printed.
 */
const NEW_KEY = /\b(?:[Kk][Ee][Yy]|[Dd][Oo][Hh]\s*(?:[Ii][Ss]|=))\s*(?:of\s*|:\s*|=\s*)?([A-G])(?:\s*(♭|♯|#|b|flat|sharp))?(?![A-Za-z])/;
function keyPrinted(text: string, row: PdfChar[]): { name: string; x: number } | null {
  const m = text.match(NEW_KEY);
  if (!m) return null;
  const acc = m[2] ?? '';
  const name = m[1] + (acc === '♭' || acc === 'b' || acc === 'flat' ? '♭' : acc === '♯' || acc === '#' || acc === 'sharp' ? '♯' : '');
  const ink = row.filter((c) => c.c.trim());
  const word = m[0].slice(0, 3).toLowerCase();
  const at = ink.findIndex((c, i) => ink.slice(i, i + 3).map((g) => g.c).join('').toLowerCase() === word);
  return { name, x: at >= 0 ? ink[at].x0 : (ink[0]?.x0 ?? 0) };
}

/*
 * Sections (owner's report, 21 November 2026: scanning didn't find "chorus, verses, refrain"). On the owner's typed
 * sheets a section's label is printed three ways: on a row of its own over the line it starts ("VERSE ONE:",
 * "Refrain", "CHORUS 1 2 3 4 5" over the bar numbers), before the line's first notes ("Ref. s :s :f", "VERSE 1
 * :m1"), or before a row of words ("CHR: I know"). Printed over the middle of a line it starts there, which a line
 * can't say, and after a line's last notes ("…:- | CH") it says what's sung next: neither is taken.
 */

/** A row's runs of characters set together (split at spaces and gaps), each with where it starts. */
function tokensOf(row: PdfChar[], main: number): { text: string; x0: number }[] {
  const out: { text: string; x0: number }[] = [];
  let prev: PdfChar | null = null;
  for (const c of row) {
    if (c.c === ' ') {
      prev = null;
      continue;
    }
    if (!prev || c.x0 - prev.x1 > 0.28 * main) out.push({ text: '', x0: c.x0 });
    out[out.length - 1].text += c.c;
    prev = c;
  }
  return out;
}

/**
 * The section a row printed on its own names ("CHORUS", "Verse 2", "VERSE ONE:", "REFRAIN 2x"), with where its
 * label starts; null if the row has anything else. Bar numbers printed along it are left out ("CHORUS 1 2 3 4 5",
 * "19. Refrain. 20. 21."): numbers in order, so a lone one by the label is its own ("Verse 1 32 33 34" is Verse 1).
 * When a row has more than one label, the first is the line's.
 */
function sectionRow(row: PdfChar[], main: number): { name: string; x: number } | null {
  const tokens = tokensOf(row, main);
  const num = (t: string) => (/^\d{1,3}\.?$/.test(t) ? parseInt(t, 10) : null);
  const nums = tokens.map((t) => num(t.text)).filter((n): n is number => n !== null);
  const isBarNumber = (t: string) => {
    const n = num(t);
    return n !== null && (nums.includes(n - 1) || nums.includes(n + 1));
  };
  let found: { name: string; x: number } | null = null;
  const labelled: string[] = [];
  for (let i = 0; i < tokens.length; ) {
    if (isBarNumber(tokens[i].text)) {
      i++;
      continue;
    }
    // A mark after the label ("*", "–") is nothing; before it, the row is something else ("- : / : CH").
    if (!/[A-Za-z0-9]/.test(tokens[i].text)) {
      if (!found) return null;
      i++;
      continue;
    }
    // A label starts with a capital ("ref." in running text is a direction: "47 ref. 48" sings the refrain there).
    let name: string | null = null;
    let taken = 0;
    for (let k = Math.min(4, tokens.length - i); k >= 1 && !name && /^[A-Z]/.test(tokens[i].text); k--) {
      const run = tokens.slice(i, i + k);
      if (run.some((t) => isBarNumber(t.text))) continue;
      name = sectionName(run.map((t) => t.text).join(' '));
      taken = k;
    }
    if (!name) return null;
    found ??= { name, x: tokens[i].x0 };
    labelled.push(name.replace(/ \d+$/, ''));
    i += taken;
  }
  // The same section named more than once is headings over columns of text ("Verse 1. Verse 2. Verse 3."), not a label.
  return new Set(labelled).size < labelled.length ? null : found;
}

/**
 * Whether a label printed at `x` is over where a line starts, in its first quarter: printed further along, its
 * section starts partway through the line, which a line can't say. On the owner's typed samples (21 November
 * 2026) the labels over a line's start were all in its first fifth, and one over a verse starting at a line's third
 * bar a third of the way along.
 */
const overStart = (x: number, line: { x0: number; x1: number }) => x < line.x0 + 0.25 * (line.x1 - line.x0);

/** A part's name printed before its row of notes ("S", "Alto:", "Bass"). */
const PART_FIRST = /^(?:Solo|Soprano|Sop|Alto|Tenor|Ten|Bass|[SATB][12]?)[.:]?$/;

/**
 * The section a label printed at the start of a row of notes names ("Ref. s :s :f", "Bass Intro d :d", "VERSE 1
 * :m1"), or null. A label starts with a capital, which notes never do.
 */
function sectionBeforeNotes(text: string): string | null {
  const tokens = text
    .replace(/^[\s¦|]+/, '')
    .replace(/^([A-Za-z.]+):(?=\S)/, '$1: ')
    .split(/\s+/)
    .filter(Boolean);
  const i = tokens.length > 1 && PART_FIRST.test(tokens[0]) ? 1 : 0;
  if (!/^[A-Z]/.test(tokens[i] ?? '')) return null;
  for (let k = Math.min(3, tokens.length - i); k >= 1; k--) {
    const name = sectionName(tokens.slice(i, i + k).join(' '));
    if (name) return name;
  }
  return null;
}

/** More than five rows of notes is several lines of music: split at ruled lines, or evenly. */
function splitTall(system: System, across: number[]): System[] {
  const idx = system.rows.flatMap(([k], i) => (k === 'n' ? [i] : []));
  if (idx.length <= 5) return [system];
  const { ys } = system;
  const n = system.rows.length;
  const cuts: number[] = [];
  for (let k = 1; k < n; k++) if (across.some((a) => ys[k - 1] < a && a < ys[k] - 0.6 * system.main)) cuts.push(k);
  let pieces: number[][] = [];
  const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
  if (cuts.length) {
    const bounds = [0, ...cuts, n];
    pieces = bounds.slice(1).map((b, i) => range(bounds[i], b));
    const notesIn = (p: number[]) => p.filter((i) => system.rows[i][0] === 'n').length;
    if (!pieces.filter((p) => notesIn(p) > 0).every((p) => notesIn(p) >= 2 && notesIn(p) <= 5)) pieces = [];
  }
  if (!pieces.length) {
    const size = [4, 3, 2].find((k) => idx.length % k === 0) ?? 4;
    const starts = idx.filter((_, k) => k % size === 0);
    const bounds = [...starts, n];
    pieces = bounds.slice(1).map((b, i) => range(bounds[i], b));
  }
  return pieces.filter((p) => p.length).map((p, k) => ({ ...system, rows: p.map((i) => system.rows[i]), ys: p.map((i) => ys[i]), key: k ? undefined : system.key }));
}

const barsOf = (row: string) =>
  row
    .split('|')
    .map((b) => b.trim())
    .filter(Boolean);
const beatsOf = (bar: string) => bar.split(/[:/]/);

/** Moves an upbeat printed at the start of a line back into the last bar of the line before. */
function mergeUpbeats(systems: System[]): void {
  const counts = new Map<number, number>();
  for (const s of systems) for (const [k, t] of s.rows) if (k === 'n') for (const b of barsOf(t).slice(1, -1)) counts.set(beatsOf(b).length, (counts.get(beatsOf(b).length) ?? 0) + 1);
  if (!counts.size) return;
  // The commonest number of beats in a bar (the first seen wins a tie, as in Python's Counter).
  let bpb = 0;
  let most = -1;
  for (const [beats, n] of counts)
    if (n > most) {
      bpb = beats;
      most = n;
    }
  for (let s = 1; s < systems.length; s++) {
    const prev = systems[s - 1];
    const cur = systems[s];
    const pRows = prev.rows.flatMap(([k], i) => (k === 'n' ? [i] : []));
    const cRows = cur.rows.flatMap(([k], i) => (k === 'n' ? [i] : []));
    if (pRows.length !== cRows.length || !pRows.length) continue;
    // A section starts with its upbeat, as its label is printed over it ("VERSE TWO:" over ": l1 :d | …").
    if (cur.section && cur.section !== prev.section) continue;
    const firsts = cRows.map((i) => barsOf(cur.rows[i][1]));
    const lasts = pRows.map((i) => barsOf(prev.rows[i][1]));
    if (firsts.some((f, i) => f.length < 2 || !lasts[i].length)) continue;
    // A dynamic typed alone between bar lines ("| {p} |") is no bar to move or move into.
    const marksOnly = (bar: string) => !bar.replace(/\{[^{}]*\}/g, '').trim();
    if (firsts.some((f) => marksOnly(f[0])) || lasts.some((l) => marksOnly(l[l.length - 1]))) continue;
    const b = beatsOf(firsts[0][0]).length;
    if (b >= bpb || firsts.some((f) => beatsOf(f[0]).length !== b)) continue;
    const merged: string[] = [];
    let ok = true;
    for (let i = 0; i < firsts.length; i++) {
      const f = firsts[i];
      const l = lasts[i];
      const last = l[l.length - 1];
      const beats = beatsOf(last);
      const seps = last.match(/[:/]/g) ?? [];
      if (beats.length + b === bpb) merged.push(`${last} :${f[0]}`);
      else if (beats.length === bpb && beats.slice(-b).every((x) => !x.trim())) {
        const keep = beats.slice(0, -b);
        let text = keep[0];
        keep.slice(1).forEach((beat, k) => (text += ` ${seps[k]}${beat.trim()}`));
        text += keep.length <= seps.length ? ` ${seps[keep.length - 1]}${f[0]}` : '';
        merged.push(text);
      } else {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    pRows.forEach((i, k) => (prev.rows[i] = ['n', `${[...lasts[k].slice(0, -1), merged[k]].join(' | ')} |`]));
    cRows.forEach((i, k) => (cur.rows[i] = ['n', `${firsts[k].slice(1).join(' | ')} |`]));
  }
}

const PARTS: Record<number, string[]> = { 1: ['S'], 2: ['S', 'A'], 3: ['S', 'A', 'B'], 4: ['S', 'A', 'T', 'B'], 5: ['Solo', 'S', 'A', 'T', 'B'] };
const WORDISH = /[A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ]/;
// A tempo or metronome mark printed between lines ("Andante. M. 70"): not words.
const TEMPO = /\b(?:Largo|Larghetto|Lento|Adagio|Andante|Andantino|Moderato|Allegretto|Allegro|Vivace|Presto|Maestoso|Grave)\b|\bM\.\s*M?\.?\s*=?\s*\d{2,3}\b/;
const PART_LABEL = /^(?:Solo|Soprano|Sop|Alto|Tenor|Ten|Bass|[SATB][12]?)[.:]?$/;

/**
 * How many characters at the start of a row are a part's name printed beside
 * the music ("S", "Alto:"), set bigger than the row or standing left of where
 * the music starts (`x0`); -1 when that's all the row has, 0 when there's none.
 */
function labelAt(row: PdfChar[], x0: number | null): number {
  let i = 0;
  while (i < row.length && row[i].c === ' ') i++;
  let j = i;
  // The name ends at a gap or a change of type size (a big "B" set tight against the bass's first note).
  while (j < row.length && row[j].c !== ' ' && (j === i || (row[j].x0 - row[j - 1].x1 < 0.3 * row[j].size && Math.abs(row[j].size - row[i].size) <= 0.15 * row[i].size))) j++;
  const token = row.slice(i, j);
  if (!token.length || !PART_LABEL.test(token.map((c) => c.c).join(''))) return 0;
  const rest = row.slice(j).filter((c) => c.c !== ' ');
  if (!rest.length) return -1;
  const end = token[token.length - 1].x1;
  const big = median(token.map((c) => c.size)) >= 1.15 * median(rest.map((c) => c.size));
  const apart = x0 !== null && end <= x0 - 1 && rest[0].x0 - end >= 0.5 * rest[0].size;
  return big || apart ? j : 0;
}

/**
 * The drawn lines through a line of music's rows of notes, as bar lines or
 * medium accents (a 4/4 bar's half-bar line). Where long lines run down
 * through several rows and short ones are drawn inside single rows between
 * them, the long ones are the bar lines; in a line of one row, the thick
 * ones are (thin ones between them are the accents).
 */
function drawnLines(notes: { y: number; main: number }[], segs: Seg[], x0: number, x1: number, main: number): Drawn[] {
  const through = segs.map((s) => [s, notes.filter((n) => crosses(s, n.y, n.main)).length] as const).filter(([, k]) => k > 0);
  const places = (list: Seg[]) =>
    list
      .map((s) => s[0])
      .sort((a, b) => a - b)
      .filter((x, i, xs) => i === 0 || x - xs[i - 1] >= 2);
  /** The accents, when `isBar` splits the lines the way a sheet would: bar lines inside the music with a few lines between them. */
  const accentsBy = (isBar: (s: Seg, k: number) => boolean): Set<Seg> | null => {
    const bars = places(through.filter(([s, k]) => isBar(s, k)).map(([s]) => s));
    const inside = bars.filter((x) => x > x0 + main && x < x1 - main);
    // Lines well inside the music only: a brace or bracket drawn at the edges isn't one (a last note's
    // octave mark can reach past it).
    const between = places(through.filter(([s, k]) => !isBar(s, k)).map(([s]) => s)).filter((x) => x > x0 + 0.5 * main && x < x1 - 0.5 * main && !bars.some((b) => Math.abs(b - x) < 2));
    if (!inside.length || !between.length) return null;
    // A medium accent in most bars and never two in one, as on a sheet in 4/4 or 6/8 (a stray short line isn't one).
    const edges = [x0, ...inside, x1];
    const perBar = edges.slice(1).map((end, k) => between.filter((x) => x > edges[k] && x < end).length);
    if (perBar.some((n) => n > 1) || perBar.filter((n) => n === 1).length < 0.6 * perBar.length) return null;
    return new Set(through.filter(([s, k]) => !isBar(s, k) && between.some((x) => Math.abs(x - s[0]) < 2)).map(([s]) => s));
  };
  const heaviest = Math.max(0, ...through.map(([s]) => s[3] ?? 0));
  const accents = accentsBy((_, k) => k >= 2) ?? (heaviest > 0 ? accentsBy((s) => (s[3] ?? 0) > 0.5 * heaviest) : null) ?? new Set<Seg>();
  return through.map(([s]) => [s[0], s[1], s[2], accents.has(s) ? '┆' : '¦']);
}

/**
 * The short lines drawn across a page, run together where they touch (some programs draw an underline in
 * pieces, one for each run of text), and not a table's rules: those meet a drawn line down at an end, or run
 * on into the next cell.
 */
function underlines(page: PageText): [number, number, number][] {
  const lines = [...(page.unders ?? [])].sort((a, b) => a[2] - b[2] || a[0] - b[0]);
  const joined: [number, number, number][] = [];
  for (const [x0, x1, y] of lines) {
    const prev = joined.find((j) => Math.abs(j[2] - y) < 0.6 && x0 <= j[1] + 1.5 && x1 >= j[0] - 1.5);
    if (prev) {
      prev[0] = Math.min(prev[0], x0);
      prev[1] = Math.max(prev[1], x1);
    } else joined.push([x0, x1, y]);
  }
  const atEnd = (x: number, y: number) => page.segs.some(([sx, top, bottom]) => Math.abs(sx - x) < 2 && top <= y + 2 && bottom >= y - 2);
  return joined.filter(([x0, x1, y]) => !atEnd(x0, y) && !atEnd(x1, y));
}

/** A note's first letter in a row ("d", the "f" of "fe"), as against the second letter of "fe" or "ta". */
const noteStart = (c: PdfChar) => /^[drmfslt]$/.test(c.c);
const isLetter = (c: PdfChar) => /^[A-Za-z]$/.test(c.c);

/**
 * A row of notes' items with each slur printed under it in brackets (owner's request, 21 November 2026: slurs are
 * needed to read sol-fa): a line drawn just under two notes or more of the row, from the first note under it to
 * the last, as a typist underlines the notes sung to one syllable (`m'.d'` underlined is `(m'.d')`). On the
 * owner's typed sheets these are short lines a little under the notes' baseline; a table's rules are left out
 * (`underlines`), and so is one under a single note, under a word or a dynamic, or as long as a bar of eight
 * beats. On the 81 typed sample sheets (21 November 2026) it found slurs on 411 of 1,082 lines (51 sheets),
 * changed nothing else in any line and gave the checker no new problems; rows of words with as many syllables
 * as notes that take one rose from 144 to 242 of 918 on those lines (344 rows nearer, 158 further off, mostly
 * where a row's words are another part's or a chant's).
 */
function withSlurs(items: Item[], row: PdfChar[], y: number, main: number, lines: [number, number, number][]): Item[] {
  const ink = row.filter((c) => c.c !== ' ');
  // The row's runs of letters set together: notes ("d", "fe", "rm") or a word ("Chorus", "descant").
  const runOf = new Map<PdfChar, number>();
  const runs: string[] = [];
  ink.forEach((c, i) => {
    if (!isLetter(c)) return;
    const prev = ink[i - 1];
    if (!(prev && isLetter(prev) && c.x0 - prev.x1 < 0.3 * main)) runs.push('');
    runs[runs.length - 1] += c.c;
    runOf.set(c, runs.length - 1);
  });
  const added: Item[] = [];
  let taken = -Infinity;
  for (const [x0, x1, at] of lines) {
    if (at <= y || at > y + 0.45 * main || x1 - x0 > 8 * main) continue;
    const inside = ink.filter((c) => (c.x0 + c.x1) / 2 >= x0 && (c.x0 + c.x1) / 2 <= x1);
    // Only notes underlined (and rests): a word, a label ("Chorus") or a dynamic ("mf") underlined with them isn't a slur.
    const notNotes = (run: string) => run !== 'x' && (!NOTE_RUN.test(run) || (run !== 'f' && DYNAMIC_ONLY.test(run)));
    if (inside.some((c) => runOf.has(c) && notNotes(runs[runOf.get(c)!]))) continue;
    const under = inside.filter(noteStart);
    if (under.length < 2 || under[0].x0 <= taken) continue;
    const last = under[under.length - 1];
    // The note's second letter ("fe", "ta") is part of it.
    const next = ink[ink.indexOf(last) + 1];
    const end = next && /^[ea]$/.test(next.c) && next.x0 - last.x1 < 0.3 * main ? next.x1 : last.x1;
    added.push([under[0].x0 - 0.02, under[0].x0 - 0.01, '('], [end + 0.01, end + 0.02, ')']);
    taken = end;
  }
  if (!added.length) return items;
  return [...items, ...added].sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
}

/** The heading lines and each line of music (rows of notes and words), page by page. */
export function readSystems(pages: PageText[]): { header: string[]; systems: System[]; printed: TypedLine[]; music: number } {
  const header: string[] = [];
  const systems: System[] = [];
  let music = 0;
  // Keys and tempos printed after the heading, with where they're printed: each goes to the line of music just below it.
  const keys: { name: string; x: number; y: number; page: number }[] = [];
  const tempos: { text: string; y: number; page: number }[] = [];
  // Sections' labels, with where they're printed: each to the line it's printed over or beside.
  const labels: { name: string; x: number; y: number; page: number }[] = [];
  pages.forEach((page, number) => {
    music += page.music;
    if (!page.chars.length) return;
    const { rows, base, size } = rowsOf(page.chars);
    const { segs, across } = page;
    const lines = underlines(page).sort((a, b) => a[0] - b[0]);
    let cur: System | null = null;
    let lastY: number | null = null;
    // A section's label over where the lines start has been passed: the next row of notes starts a line.
    let newLine = false;
    const pageSystems: System[] = [];
    // Each system's rows of notes, written out once all its rows are known (the drawn lines depend on them all).
    const noteRows = new Map<System, { at: number; row: PdfChar[]; y: number; main: number }[]>();
    const pageJumps: { y: number; jumps: { mark: string; x0: number; x1: number }[] }[] = [];
    rows.forEach((whole, i) => {
      const y = base[i];
      const main = size[i];
      const label = labelAt(whole, cur ? cur.x0 : null);
      if (label < 0) return; // a part's name on a row of its own
      const r = label ? whole.slice(label) : whole;
      const plain = rowText(r, y, main, []);
      // Dynamics printed on a row of their own ("mf", "p"): neither notes ("mf" reads as two) nor words. Not placed yet.
      if (dynamicsOnly(plain)) return;
      // Repeats and jumps on a row of their own ("D.C. al Fine", a segno over the notes): for the line nearest them.
      const jumps = jumpsRow(r, main);
      if (jumps?.length) {
        pageJumps.push({ y, jumps });
        // "CODA" over a line is where the coda starts, as well as the sign a "To Coda" goes to.
        const coda = sectionRow(r, main);
        if (coda) labels.push({ ...coda, y, page: number });
        return;
      }
      const gap = lastY !== null ? y - lastY : 1e9;
      const ink = r.filter((c) => c.c !== ' ');
      const solfa = isSolfa(plain);
      if (cur && !solfa && ink.length <= 3 && main < 0.7 * cur.main) return; // a stray small figure
      // A section's label on a row of its own ("CHORUS", "VERSE ONE:"): neither words nor the heading, but where
      // the lines are cut it counts as a row of words would. Printed over where the lines start, the next row of
      // notes starts a new line of music; printed further along ("Verse 1." over the middle of a line, between
      // its rows), the line goes on.
      const named = solfa ? null : sectionRow(r, main);
      if (named) {
        labels.push({ ...named, y, page: number });
        if (cur && gap <= 2.6 * main) lastY = y;
        else if (gap > 2.6 * main) cur = null;
        if (cur && overStart(named.x, cur)) newLine = true;
        return;
      }
      // A key printed after the heading (the heading's is the song's): kept for the line below it, and not words.
      const keyHere = !solfa && (systems.length || pageSystems.length) ? keyPrinted(plain, whole) : null;
      if (keyHere) keys.push({ ...keyHere, y, page: number });
      const tempoHere = !solfa && (systems.length || pageSystems.length) ? tempoRow(plain) : '';
      if (tempoHere) tempos.push({ text: tempoHere, y, page: number });
      if (solfa) {
        if (!cur || gap > 2.6 * main || newLine) {
          cur = { rows: [], ys: [], main, page: number, x0: 1e9, x1: 0 };
          pageSystems.push(cur);
          noteRows.set(cur, []);
        }
        cur.x0 = Math.min(cur.x0, ink[0].x0);
        cur.x1 = Math.max(cur.x1, ink[ink.length - 1].x1);
        // A section's label before the notes ("Ref. s :s"): `toAbu` leaves it out of them.
        const before = sectionBeforeNotes(plain);
        if (before) labels.push({ name: before, x: ink[0].x0, y, page: number });
        noteRows.get(cur)?.push({ at: cur.rows.length, row: r, y, main });
        cur.rows.push(['n', '']);
        cur.ys.push(y);
        lastY = y;
        newLine = false;
      } else if (cur && gap <= 2.6 * main && WORDISH.test(plain) && !/^[\d\s]+$/.test(plain) && !TEMPO.test(plain) && !tempoHere) {
        if (!keyHere) {
          // A section's label before the words ("Refrain: Hosanna"): the line's, and not words.
          const before = sectionBeforeWords(plain);
          if (before) labels.push({ name: before.name, x: ink[0].x0, y, page: number });
          cur.rows.push(['w', before ? before.words : plain]);
          cur.ys.push(y);
        }
        lastY = y;
      } else {
        if (!systems.length && !pageSystems.length) header.push(plain);
        if (gap > 2.6 * main) cur = null;
      }
    });
    // Each row of repeats and jumps to the line of music nearest it, if it's close.
    const jumpsFor = new Map<System, { mark: string; x0: number; x1: number }[]>();
    for (const { y, jumps } of pageJumps) {
      const near = pageSystems
        .map((s) => ({ s, d: Math.min(...(noteRows.get(s) ?? []).map((n) => Math.abs(n.y - y))) }))
        .filter(({ s, d }) => d < 3 * s.main)
        .sort((a, b) => a.d - b.d)[0];
      if (near) jumpsFor.set(near.s, [...(jumpsFor.get(near.s) ?? []), ...jumps]);
    }
    for (const s of pageSystems) {
      const notes = noteRows.get(s) ?? [];
      const drawn = drawnLines(notes, segs, s.x0, s.x1, s.main);
      const ruled = notes.map((n) => drawn.some((d) => crosses([d[0], d[1], d[2]], n.y, n.main)));
      // In a ruled row a typed "|" is a half-bar line; in a plain one it's a bar line (as is a tall one, "¦").
      const isBar = ruled.map((r) => (r ? (x: string) => x === '¦' : (x: string) => x === '|' || x === '¦'));
      const items = notes.map((n, k) => withSlurs(rowItems(n.row, n.y, n.main, ruled[k] ? drawn : []), n.row, n.y, n.main, lines));
      // The repeats and jumps printed over or under it go in its top row, as stand-ins until it's written out.
      let jumpMarks: string[] = [];
      const jumps = jumpsFor.get(s);
      if (jumps && notes.length) ({ items: items[0], marks: jumpMarks } = withJumps(items[0], notes[0].row, notes[0].main, jumps, isBar[0]));
      const put = (t: string) => t.replace(/[\uE020-\uE03F]/g, (c) => `{${jumpMarks[c.charCodeAt(0) - 0xe020] ?? ''}}`);
      const texts = notes.map((n, k) => put(toAbu(itemsText(items[k], n.main), ruled[k])));
      const aligned = alignBars(items, isBar, s.main);
      const lined = aligned ? withRests(aligned.map((it, k) => put(toAbu(itemsText(it, notes[k].main), ruled[k])))) : null;
      notes.forEach((n, k) => (s.rows[n.at] = lined && lined[k] !== texts[k] ? ['n', texts[k], lined[k]] : ['n', texts[k]]));
      systems.push(...splitTall(s, across));
    }
  });
  // Each printed key to the line of music printed just below it, if it's close above that line's first row of notes.
  for (const k of keys) {
    const firstNotes = (s: System) => Math.min(...s.ys.filter((_, i) => s.rows[i][0] === 'n'));
    const below = systems.filter((s) => s.page === k.page && firstNotes(s) > k.y).sort((a, b) => firstNotes(a) - firstNotes(b))[0];
    if (below && firstNotes(below) - k.y < 4 * below.main) below.key = { name: k.name, x: k.x };
  }
  for (const t of tempos) {
    const firstNotes = (s: System) => Math.min(...s.ys.filter((_, i) => s.rows[i][0] === 'n'));
    const below = systems.filter((s) => s.page === t.page && firstNotes(s) > t.y).sort((a, b) => firstNotes(a) - firstNotes(b))[0];
    if (below && firstNotes(below) - t.y < 4 * below.main) below.tempo = t.text;
  }
  // Each section's label to the line of music it's printed beside (at a row's start) or just above, if it's over
  // where the line starts; the topmost wins. Beside means among its rows of notes: a label among rows of words under
  // the last (verses printed under the music) isn't the line's.
  const notesYs = (s: System) => s.ys.filter((_, i) => s.rows[i][0] === 'n');
  for (const l of [...labels].sort((a, b) => a.page - b.page || a.y - b.y)) {
    const onPage = systems.filter((s) => s.page === l.page);
    const beside = onPage.find((s) => l.y >= Math.min(...notesYs(s)) - 0.3 * s.main && l.y <= Math.max(...notesYs(s)) + 0.3 * s.main);
    const firstNotes = (s: System) => Math.min(...notesYs(s));
    const below = onPage.filter((s) => firstNotes(s) > l.y).sort((a, b) => firstNotes(a) - firstNotes(b))[0];
    const at = beside ?? (below && firstNotes(below) - l.y < 4 * below.main ? below : undefined);
    if (at && !at.section && overStart(l.x, at)) at.section = l.name;
  }
  const printed: TypedLine[] = systems.map((s) => ({
    page: s.page,
    box: [s.x0 - 14, Math.min(...s.ys) - 1.2 * s.main, s.x1 + 14, Math.max(...s.ys) + 0.7 * s.main],
    rows: s.rows.map(([k, t]) => [k, t] as ['n' | 'w', string]),
  }));
  mergeUpbeats(systems);
  return { header, systems, printed, music };
}

/** A typed sheet read from its pages' text: the heading, and each line in SolfaScores' format with where it's printed. */
export function readTypedSheet(pages: PageText[]): TypedSheet {
  const { header, systems, printed, music } = readSystems(pages);
  const { key, time, tempo } = headerInfo(header);
  const title = header.find((h) => /[A-Za-z]{3}/.test(h))?.trim() ?? '';
  const lines = systems.map((s, i) => {
    // A sheet that prints the label on every line of a section ("CH" before each line of the chorus) starts it
    // once: a line labelled as the line before it carries on.
    const section = s.section && s.section !== systems[i - 1]?.section ? s.section : undefined;
    const n = s.rows.filter(([k]) => k === 'n').length;
    const names = PARTS[n] ?? Array.from({ length: n }, (_, k) => `P${k + 1}`);
    const out: string[] = [];
    const alt: string[] = [];
    let k = 0;
    let part: string | null = null;
    let words = 0;
    for (const [kind, text, lined] of s.rows) {
      if (kind === 'n') {
        // A tempo printed over the line starts the top part's row (it's for every part).
        const first = k === 0 && s.tempo ? `${markOf(s.tempo)}` : '';
        part = names[k++];
        out.push(`${part.padEnd(2)} ${first}${text.replace(/ {2,}/g, ' ')}`);
        alt.push(`${part.padEnd(2)} ${first}${(lined ?? text).replace(/ {2,}/g, ' ').trim()}`);
      } else if (part) {
        const w = `W  ${text.replace(/-\s+/g, '-').trim()}`;
        out.push(w);
        alt.push(w);
        words++;
      }
    }
    const text = out.join('\n');
    const lined = alt.join('\n');
    // A printed key counts from the line's start, if it's printed over the line's first third and the line has no
    // bridge notes (which, where printed, say exactly where each part changes key).
    const key = s.key && s.key.x < s.x0 + 0.35 * (s.x1 - s.x0) && !text.includes('=') ? s.key.name : undefined;
    return { page: s.page, box: printed[i].box, parts: names, words, text, ...(lined !== text ? { lined } : {}), ...(key ? { key } : {}), ...(section ? { section } : {}) };
  });
  return { title, key, time, tempo, lines, staff: music > 50 };
}
