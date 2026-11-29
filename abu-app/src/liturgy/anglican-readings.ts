/**
 * The Church of Nigeria's Holy Communion readings for a day (anglican.ts), as references, from
 * public/liturgy/anglican.json (scripts/readings/anglican). Sundays, holy days, Holy Week, Easter Week, the Rogation
 * Days and Christmas Eve have readings that are the same every year; other weekdays' change from year to year in the
 * Church's lectionary, so they have none here. Also the words under the day's name, and the songs that suit it.
 */
import type { AnglicanDay } from './anglican';
import type { Reading } from './readings';
import { colourText } from './words';

export interface AnglicanData {
  source: string;
  /** "trinity-5": [part, reference, or another reference...]. */
  days: Record<string, string[][]>;
}

const LABELS: Record<string, string> = { Ps: 'Psalm', R1: 'Old Testament', R2: 'Epistle', Gos: 'Gospel' };

export function anglicanReadings(day: AnglicanDay, data: AnglicanData): Reading[] {
  return (data.days[day.key] ?? []).map(([part, ...refs]) => ({ part, label: LABELS[part] ?? part, refs }));
}

/** "Trinity V · Green", "Holy day · Red", "Lent IV · Purple or rose", "No colour" (Easter Eve). */
export function anglicanLine(day: AnglicanDay): string {
  const short = day.short && !day.name.startsWith(day.short) ? day.short : '';
  return [day.rank === 'holy-day' ? 'Holy day' : '', short, day.colours.length ? colourText(day.colours) : 'No colour'].filter(Boolean).join(' · ');
}

/** What else the day is, where its name doesn't say: "Fathers’ Day", the Sunday a holy day is kept on. */
export function anglicanNotes(day: AnglicanDay): string {
  const also = day.also.filter((x) => !day.name.includes(x.replace(/ Day$/, '')));
  return also.length ? `Also: ${also.join(' · ')}` : '';
}

const SEASON_TAGS: Partial<Record<AnglicanDay['season'], string>> = { advent: 'Advent', christmas: 'Christmas', lent: 'Lent', 'holy-week': 'Lent', easter: 'Easter', pentecost: 'Pentecost' };

/** The song tags (src/lib/tags.ts) that suit a service on the day: the season's, and Marian on Our Lady's days. */
export function anglicanTags(day: AnglicanDay): string[] {
  const tags: string[] = [];
  if (/Blessed Virgin Mary/.test(day.name)) tags.push('Marian');
  const season = day.key === 'easter-eve' ? 'Easter' : SEASON_TAGS[day.season];
  if (season) tags.push(season);
  return tags;
}
