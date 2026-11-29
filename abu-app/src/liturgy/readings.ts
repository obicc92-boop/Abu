/**
 * A Mass's readings, as references ("Isaiah 63:16b-17; 64:1, 3b-8"), for the day the calendar gives (calendar.ts),
 * from public/liturgy/readings.json (built by scripts/readings/build.py from a public-domain list of the Lectionary's
 * references; the readings' texts are copyrighted translations and aren't in the app).
 *
 * Sundays, solemnities and feasts have their own readings, by the Sunday year (A, B or C). A weekday's and a
 * memorial's Mass take the weekday's readings (in Ordinary Time the first reading and psalm by the weekday year, I or
 * II), and a memorial's own readings, where it has them, are offered too. Christmas has four Masses (the evening
 * before, the night, dawn and the day), told apart by the time; some solemnities have a Vigil Mass the evening before.
 */
import type { LiturgicalDay } from './calendar';

export interface ReadingsData {
  source: string;
  /** "advent-1" (every year), "advent-1|B" (Year B only): [part, reference, or another reference...]. */
  days: Record<string, string[][]>;
}

export interface Reading {
  /** R1, Ps, R2, Seq, Acc, Gos, Proc (Palm Sunday's procession), Common; V1 to V8 and VP1 to VP8 at the Easter Vigil. */
  part: string;
  label: string;
  /** The reference, then any other that may be read instead (a shorter form, a choice). */
  refs: string[];
}

export interface MassReadings {
  /** Which Mass, where the day has more than one: "Vigil Mass", "Mass during the Night"... */
  mass?: string;
  readings: Reading[];
  /** On a memorial, the saint's own readings, which may be used instead of the weekday's. */
  saint?: { title: string; readings: Reading[] };
}

const ORDER = ['Proc', ...Array.from({ length: 8 }, (_, i) => [`V${i + 1}`, `VP${i + 1}`]).flat(), 'R1', 'Ps', 'R2', 'Seq', 'Acc', 'Gos', 'Common'];
const LABELS: Record<string, string> = { Proc: 'Procession', R1: 'First reading', Ps: 'Psalm', R2: 'Second reading', Seq: 'Sequence', Acc: 'Gospel acclamation', Gos: 'Gospel', Common: 'From the Common of', V8: 'Epistle' };

function labelOf(part: string): string {
  if (LABELS[part]) return LABELS[part];
  if (/^V\d$/.test(part)) return `Reading ${part.slice(1)}`;
  if (/^VP\d$/.test(part)) return 'Psalm';
  return part;
}

/** A day's readings: those for every year, with the year's own in place of any they replace. */
export function lookup(data: ReadingsData, key: string, years: readonly string[]): Reading[] {
  const parts = new Map<string, string[]>();
  for (const k of [key, ...years.map((y) => `${key}|${y}`)]) for (const [part, ...refs] of data.days[k] ?? []) parts.set(part, refs);
  return [...parts]
    .sort(([p], [q]) => ORDER.indexOf(p) - ORDER.indexOf(q))
    .map(([part, refs]) => ({ part, label: labelOf(part), refs }));
}

/** Christmas's four Masses: the Vigil the evening before, then by the hour: the night, dawn, the day. */
function christmasMass(vigil: boolean, hour: number): [string, string] {
  if (vigil) return hour >= 22 ? ['christmas~night', 'Mass during the Night'] : ['christmas~vigil', 'Vigil Mass'];
  if (hour < 5) return ['christmas~night', 'Mass during the Night'];
  if (hour < 8) return ['christmas~dawn', 'Mass at Dawn'];
  return ['christmas', 'Mass during the Day'];
}

const OWN = new Set(['solemnity', 'feast', 'sunday', 'triduum', 'commemoration']);

/**
 * The readings for a Mass on this day. `vigil`: it's the evening before (massOf); `time`: "18:00", to tell
 * Christmas's Masses apart.
 */
export function readingsFor(day: LiturgicalDay, data: ReadingsData, { vigil = false, time = '' }: { vigil?: boolean; time?: string } = {}): MassReadings {
  const years = [day.sundayCycle, day.weekdayCycle];
  if (!OWN.has(day.rank)) {
    const saint = day.key !== day.seasonKey ? lookup(data, day.key, years) : [];
    return { readings: lookup(data, day.seasonKey, years), saint: saint.length ? { title: day.title, readings: saint } : undefined };
  }
  if (day.key === 'christmas') {
    const hour = time ? Number(time.split(':')[0]) : 12;
    const [key, mass] = christmasMass(vigil, hour);
    return { mass, readings: lookup(data, key, years) };
  }
  if (day.key === 'easter-vigil') return { mass: 'The Easter Vigil', readings: lookup(data, day.key, years) };
  if (vigil && data.days[`${day.key}~vigil`]) return { mass: 'Vigil Mass', readings: lookup(data, `${day.key}~vigil`, years) };
  return { readings: lookup(data, day.key, years) };
}
