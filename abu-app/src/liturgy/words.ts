/** The Church's day in a few words for the Plan screen and a Mass's page: "Year B · Purple", "Feast · Red". */
import type { Colour, LiturgicalDay } from './calendar';

const COLOUR_WORDS: Record<Colour, string> = { green: 'green', purple: 'purple', rose: 'rose', white: 'white', red: 'red', black: 'black' };

/** "Purple", "Rose or purple". */
export function colourText(colours: readonly Colour[]): string {
  const text = colours.map((c) => COLOUR_WORDS[c]).join(' or ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const RANK_WORDS: Partial<Record<LiturgicalDay['rank'], string>> = { solemnity: 'Solemnity', feast: 'Feast', memorial: 'Memorial', commemoration: 'Commemoration' };

/** The moveable feasts whose readings change with the Sunday year. */
const SUNDAY_YEAR = new Set(['ascension', 'pentecost', 'trinity', 'corpus-christi', 'sacred-heart', 'christ-the-king', 'holy-family', 'baptism-of-the-lord', 'palm-sunday', 'easter']);

/**
 * The year of the readings, where it matters: "Year B" for Sundays (and the feasts read like them), "Year I" for
 * weekdays in Ordinary Time, whose first reading changes with it; nothing for a saint's own feast.
 */
export function readingYear(day: LiturgicalDay): string {
  const sunday = new Date(`${day.date}T12:00:00Z`).getUTCDay() === 0;
  if (sunday || SUNDAY_YEAR.has(day.key)) return `Year ${day.sundayCycle}`;
  if (day.season === 'ordinary' && (day.rank === 'weekday' || day.rank === 'memorial')) return `Year ${day.weekdayCycle}`;
  return '';
}

/** "Year B · Purple", "Feast · Red", "Memorial · Year II · Red". */
export function dayLine(day: LiturgicalDay): string {
  return [RANK_WORDS[day.rank], readingYear(day), colourText(day.colours)].filter(Boolean).join(' · ');
}
