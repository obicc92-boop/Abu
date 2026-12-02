/**
 * Where the music is across a sheet's line picture and across the same line of sol-fa drawn in one row, both ways
 * (beat to place, place to beat), for Check line by line to move the two together (src/components/sheet-follow.tsx).
 * Pure module: no React.
 */
import type { BarSpan } from './bars';
import type { ScoreSystem } from './layout';

/** Where the bars and voices' staves are in a picture, in its pixels (the library's lines: SheetLine.layout). */
export interface SheetLayout {
  bars: [number, number][];
  staves?: Record<string, [number, number]>;
}

export interface Places {
  /** Where a beat of the line is, across. */
  x(beat: number): number;
  /** The beat at a place across. */
  beat(x: number): number;
}

/**
 * The stretch of the picture to show: a voice's staff, or every voice's, with room for the notes over it and the
 * words under it; the whole picture where the staves aren't known. `staff`: a staff's height (0 if unknown).
 */
export function sheetCrop(picture: { height: number; layout?: SheetLayout }, part: string | null): { top: number; bottom: number; staff: number } {
  const staves = picture.layout?.staves;
  const own = part && staves?.[part] ? [staves[part]] : staves ? Object.values(staves) : [];
  if (!own.length) return { top: 0, bottom: picture.height, staff: 0 };
  const staff = Math.max(...own.map(([t, b]) => b - t));
  return {
    top: Math.max(0, Math.min(...own.map(([t]) => t)) - 1.5 * staff),
    bottom: Math.min(picture.height, Math.max(...own.map(([, b]) => b)) + 1.4 * staff),
    staff,
  };
}

/** A beat's share of its bar, kept within it. */
const within = (bar: BarSpan, beat: number) => Math.max(0, Math.min(1, (beat - bar.from) / Math.max(1e-6, bar.to - bar.from)));

/**
 * Across a sheet's line, in its pixels: by the bars' edges where the picture's bars are the line's (the first bar's
 * music after the clef and key at the line's start: about two staves' heights, at most 30% of the bar), else spread
 * evenly across the picture's music (7% to 97% of its width).
 */
export function sheetPlaces(picture: { width: number; layout?: SheetLayout }, bars: BarSpan[], total: number, staff = 0): Places {
  const marks = picture.layout?.bars;
  if (!marks || marks.length !== bars.length || !bars.length) {
    const w = picture.width;
    return {
      x: (b) => w * (0.07 + 0.9 * (Math.max(0, Math.min(total, b)) / Math.max(1e-6, total))),
      beat: (x) => Math.max(0, Math.min(total, ((x / w - 0.07) / 0.9) * total)),
    };
  }
  // Where each bar's music starts and ends across the picture.
  const spans = marks.map(([x0, x1], i) => [i === 0 ? x0 + Math.min((x1 - x0) * 0.3, staff ? staff * 2.2 : (x1 - x0) * 0.18) : x0 + (x1 - x0) * 0.04, x1] as const);
  const barAt = (b: number) => {
    const i = bars.findIndex((x) => b < x.to - 1e-6);
    return i < 0 ? bars.length - 1 : i;
  };
  return {
    x: (b) => {
      const i = barAt(b);
      const [s, e] = spans[i];
      return s + within(bars[i], b) * (e - s);
    },
    beat: (x) => {
      const i = spans.findIndex(([, e]) => x < e);
      const k = i < 0 ? spans.length - 1 : i;
      const [s, e] = spans[k];
      return bars[k].from + Math.max(0, Math.min(1, (x - s) / Math.max(1e-6, e - s))) * (bars[k].to - bars[k].from);
    },
  };
}

/**
 * Across a line of sol-fa drawn in one row (each system side by side, `widths` across, its first beat `lead` in, a
 * column `char` wide for each unit of the layout's widths).
 */
export function solfaPlaces(systems: ScoreSystem[], widths: number[], lead: number, char: number): Places {
  const offsets = widths.map((_, k) => widths.slice(0, k).reduce((a, w) => a + w, 0));
  const systemAt = (b: number) => {
    const k = systems.findIndex((s) => b < s.start + s.beats - 1e-6);
    return k < 0 ? systems.length - 1 : k;
  };
  return {
    x: (b) => {
      if (!systems.length) return 0;
      const k = systemAt(b);
      const s = systems[k];
      const col = Math.max(0, Math.min(s.beats - 1, Math.floor(b - s.start + 1e-9)));
      const before = s.widths.slice(0, col).reduce((a, w) => a + w, 0);
      const part = Math.max(0, Math.min(1, b - s.start - col));
      return offsets[k] + lead + (before + part * (s.widths[col] ?? 0)) * char;
    },
    beat: (x) => {
      if (!systems.length) return 0;
      let k = offsets.findIndex((o, i) => x < o + widths[i]);
      if (k < 0) k = systems.length - 1;
      const s = systems[k];
      let at = (x - offsets[k] - lead) / char;
      for (let c = 0; c < s.beats; c++) {
        const w = s.widths[c] ?? 0;
        if (at < w || c === s.beats - 1) return s.start + c + Math.max(0, Math.min(1, at / Math.max(1e-6, w)));
        at -= w;
      }
      return s.start;
    },
  };
}
