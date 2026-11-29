/**
 * The Catholic Church's calendar, worked out for any day: what the day is ("First Sunday of Advent", "Saint Andrew,
 * apostle"), its rank, the colour of the vestments, the season, and the years of the readings (Sundays A, B or C;
 * weekdays I or II). Asked for 29 November 2026 by the owner's colleague, so a choirmaster planning a Mass sees the
 * day and chooses songs for it.
 *
 * Nothing is looked up: Easter is calculated, the seasons follow from it and from Christmas, and the saints' days come
 * from saints.ts. Which celebration a day keeps follows the Church's Table of Liturgical Days (Universal Norms on the
 * Liturgical Year, nos. 59 and 60): the celebration higher in the table wins (`prec` below, 1 the highest); a solemnity
 * that can't be kept on its day moves to the next free day (Saint Joseph in Holy Week to the Saturday before it, the
 * Annunciation in Holy Week or Easter week to the Monday after the Second Sunday of Easter, Saint John the Baptist to
 * 23 June when the Sacred Heart or Corpus Christi takes his day); other celebrations that lose are left out that year,
 * except that in Lent and from 17 December memorials can still be kept as optional ones.
 *
 * Nigeria (the default) keeps the Epiphany on the Sunday from 2 to 8 January and Corpus Christi on the Sunday after
 * Trinity; the Ascension stays on Thursday. Checked against romcal's General Roman Calendar for 1990 to 2100 and
 * GCatholic's Nigeria calendar for 2025 to 2027 (src/liturgy/README.md).
 */
import { GENERAL, NIGERIA_ADDS, NIGERIA_DROPS, type Saint } from './saints';

export type Colour = 'green' | 'purple' | 'rose' | 'white' | 'red' | 'black' | 'gold';
export type Rank = 'solemnity' | 'feast' | 'memorial' | 'optional' | 'commemoration' | 'sunday' | 'weekday' | 'triduum';
export type Season = 'advent' | 'christmas' | 'lent' | 'triduum' | 'easter' | 'ordinary';
export type CalendarName = 'nigeria' | 'general';

export interface Celebration {
  /** Stable name for the day or celebration ("advent-1", "ordinary-3-mon", "saint-andrew"), for its readings later. */
  key: string;
  /** In full: "Saint Andrew, apostle". */
  name: string;
  /** Short, for a service's title: "Saint Andrew". */
  title: string;
  rank: Rank;
  /** The vestments' colour, and any other allowed ("rose" then "purple" on Gaudete and Laetare Sundays). */
  colours: Colour[];
}

export interface LiturgicalDay extends Celebration {
  /** "2026-11-29". */
  date: string;
  season: Season;
  /** The week of the season (Ordinary Time 1 to 34; 0 from Ash Wednesday to the Saturday after it). */
  week: number;
  sundayCycle: 'A' | 'B' | 'C';
  weekdayCycle: 'I' | 'II';
  /** The day of the season, "Monday of the First Week of Advent", even when a celebration takes its place. */
  ofSeason: string;
  /** Its key ("advent-1-mon"): a memorial's Mass takes the weekday's readings. */
  seasonKey: string;
  /** What may be kept instead: optional memorials, and memorials Lent or the last days of Advent make optional. */
  options: Celebration[];
}

interface Rules {
  epiphanyOnSunday: boolean;
  ascensionOnSunday: boolean;
  corpusChristiOnSunday: boolean;
  saints: readonly { saint: Saint; proper: boolean }[];
}

const RULES: Record<CalendarName, Rules> = {
  general: { epiphanyOnSunday: false, ascensionOnSunday: false, corpusChristiOnSunday: false, saints: GENERAL.map((saint) => ({ saint, proper: false })) },
  nigeria: {
    epiphanyOnSunday: true,
    ascensionOnSunday: false,
    corpusChristiOnSunday: true,
    saints: [...GENERAL.filter((s) => !NIGERIA_DROPS.includes(s[3])).map((saint) => ({ saint, proper: false })), ...NIGERIA_ADDS.map((saint) => ({ saint, proper: true }))],
  },
};

/** A celebration as it competes for a day: `prec` is its place in the Table of Liturgical Days (1 is highest). */
interface Cand extends Celebration {
  prec: number;
  /** For a tie: the season's own day first, then the moveable feasts, then the saints. */
  order: number;
}

// Days are counted from 1 January 1970, in UTC, so no time zone or summer time can shift them.
const DAY = 864e5;
const dn = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m - 1, d) / DAY);
const weekday = (n: number) => (((n + 4) % 7) + 7) % 7;
const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
/** For the Anglican calendar (anglican.ts): a day's number, its weekday (0 Sunday), and its "2026-11-29". */
export { dn as dayNumber, isoOf as isoDay, weekday as weekdayOf };

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDINALS = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth', 'Thirteenth', 'Fourteenth', 'Fifteenth', 'Sixteenth', 'Seventeenth', 'Eighteenth', 'Nineteenth'];

/** "First" to "Thirty-Fourth". */
export function ordinal(n: number): string {
  if (n < 20) return ORDINALS[n];
  const tens = n < 30 ? 'Twent' : 'Thirt';
  return n % 10 ? `${tens}y-${ORDINALS[n % 10]}` : `${tens}ieth`;
}

/** Easter Sunday, by the Gregorian calendar's rule (the anonymous algorithm). */
export function easter(y: number): number {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  return dn(y, month, ((h + l - 7 * m + 114) % 31) + 1);
}

interface Anchors {
  jan1: number;
  epiphany: number;
  baptism: number;
  ashWednesday: number;
  palmSunday: number;
  easter: number;
  ascension: number;
  pentecost: number;
  advent: number;
  christmas: number;
}

function anchors(y: number, rules: Rules): Anchors {
  const e = easter(y);
  const christmas = dn(y, 12, 25);
  const jan6 = dn(y, 1, 6);
  const epiphany = rules.epiphanyOnSunday ? dn(y, 1, 2) + ((7 - weekday(dn(y, 1, 2))) % 7) : jan6;
  return {
    jan1: dn(y, 1, 1),
    epiphany,
    // The Sunday after 6 January; the Monday after the Epiphany when it's kept on 7 or 8 January.
    baptism: epiphany > jan6 ? epiphany + 1 : jan6 + 7 - weekday(jan6),
    ashWednesday: e - 46,
    palmSunday: e - 7,
    easter: e,
    ascension: rules.ascensionOnSunday ? e + 42 : e + 39,
    pentecost: e + 49,
    advent: christmas - (weekday(christmas) || 7) - 21,
    christmas,
  };
}

type Day = Cand & { season: Season; week: number };

const purple: Colour[] = ['purple'];
const white: Colour[] = ['white'];
const green: Colour[] = ['green'];
const red: Colour[] = ['red'];

/** The season's own day: "Second Sunday of Advent", "Thursday after Ash Wednesday", "Easter Sunday...". */
function seasonDay(n: number, a: Anchors): Day {
  const wd = weekday(n);
  const day = DAYS[wd];
  const short = day.slice(0, 3).toLowerCase();
  const date = new Date(n * DAY);
  const make = (key: string, name: string, rank: Rank, colours: Colour[], prec: number, season: Season, week: number): Day => ({ key, name, title: name, rank, colours, prec, order: 0, season, week });

  if (n === a.jan1) return make('christmas-jan-1', 'The Octave Day of Christmas', 'weekday', white, 9, 'christmas', 0);
  if (n < a.epiphany) {
    if (wd === 0) return make('christmas-2', 'Second Sunday after the Nativity of the Lord', 'sunday', white, 6, 'christmas', 0);
    return make(`christmas-jan-${date.getUTCDate()}`, `${day} of Christmas Time`, 'weekday', white, 13, 'christmas', 0);
  }
  if (n === a.epiphany) return make('epiphany', 'The Epiphany of the Lord', 'solemnity', white, 2, 'christmas', 0);
  if (n < a.baptism) return make(`epiphany-${short}`, `${day} after the Epiphany`, 'weekday', white, 13, 'christmas', 0);
  if (n < a.ashWednesday) {
    // Ordinary Time starts the day after the Baptism; the Sunday after it is the Second Sunday.
    const week = Math.floor((n - (a.baptism - weekday(a.baptism))) / 7) + 1;
    if (n === a.baptism) return make('baptism-of-the-lord', 'The Baptism of the Lord', 'feast', white, 5, 'christmas', 1);
    return wd === 0
      ? make(`ordinary-${week}`, `${ordinal(week)} Sunday in Ordinary Time${week === 3 ? ' (Sunday of the Word of God)' : ''}`, 'sunday', green, 6, 'ordinary', week)
      : make(`ordinary-${week}-${short}`, `${day} of the ${ordinal(week)} Week in Ordinary Time`, 'weekday', green, 13, 'ordinary', week);
  }
  if (n < a.palmSunday) {
    if (n === a.ashWednesday) return make('ash-wednesday', 'Ash Wednesday', 'weekday', purple, 2, 'lent', 0);
    if (n < a.ashWednesday + 4) return make(`lent-0-${short}`, `${day} after Ash Wednesday`, 'weekday', purple, 9, 'lent', 0);
    const week = Math.floor((n - a.ashWednesday - 4) / 7) + 1;
    if (wd === 0) return make(`lent-${week}`, `${ordinal(week)} Sunday of Lent${week === 4 ? ' (Laetare Sunday)' : ''}`, 'sunday', week === 4 ? ['rose', 'purple'] : purple, 2, 'lent', week);
    return make(`lent-${week}-${short}`, `${day} of the ${ordinal(week)} Week of Lent`, 'weekday', purple, 9, 'lent', week);
  }
  if (n === a.palmSunday) return make('palm-sunday', 'Palm Sunday of the Passion of the Lord', 'sunday', red, 2, 'lent', 6);
  if (n < a.easter - 3) return make(`holy-${short}`, `${day} of Holy Week`, 'weekday', purple, 2, 'lent', 6);
  if (n === a.easter - 3) return make('holy-thursday', 'Holy Thursday: the Evening Mass of the Lord’s Supper', 'triduum', white, 1, 'triduum', 6);
  if (n === a.easter - 2) return make('good-friday', 'Good Friday of the Passion of the Lord', 'triduum', red, 1, 'triduum', 6);
  if (n === a.easter - 1) return make('easter-vigil', 'Holy Saturday and the Easter Vigil', 'triduum', white, 1, 'triduum', 6);
  if (n <= a.pentecost) {
    const week = Math.floor((n - a.easter) / 7) + 1;
    if (n === a.easter) return make('easter', 'Easter Sunday of the Resurrection of the Lord', 'solemnity', white, 1, 'easter', 1);
    if (n === a.ascension) return make('ascension', 'The Ascension of the Lord', 'solemnity', white, 2, 'easter', week);
    if (n === a.pentecost) return make('pentecost', 'Pentecost Sunday', 'solemnity', red, 2, 'easter', 8);
    if (week === 1) return make(`easter-1-${short}`, `${day} within the Octave of Easter`, 'solemnity', white, 2, 'easter', 1);
    if (wd === 0) return make(`easter-${week}`, `${ordinal(week)} Sunday of Easter${week === 2 ? ' (Divine Mercy Sunday)' : ''}`, 'sunday', white, 2, 'easter', week);
    return make(`easter-${week}-${short}`, `${day} of the ${ordinal(week)} Week of Easter`, 'weekday', white, 13, 'easter', week);
  }
  if (n < a.advent) {
    // Counted back from Advent: the last week before it is the Thirty-Fourth.
    const week = 34 - Math.floor((a.advent - 1 - n) / 7);
    return wd === 0
      ? make(`ordinary-${week}`, `${ordinal(week)} Sunday in Ordinary Time`, 'sunday', green, 6, 'ordinary', week)
      : make(`ordinary-${week}-${short}`, `${day} of the ${ordinal(week)} Week in Ordinary Time`, 'weekday', green, 13, 'ordinary', week);
  }
  if (n < a.christmas) {
    const week = Math.floor((n - a.advent) / 7) + 1;
    if (wd === 0) return make(`advent-${week}`, `${ordinal(week)} Sunday of Advent${week === 3 ? ' (Gaudete Sunday)' : ''}`, 'sunday', week === 3 ? ['rose', 'purple'] : purple, 2, 'advent', week);
    const d = date.getUTCDate();
    if (date.getUTCMonth() === 11 && d >= 17) return make(`advent-dec-${d}`, `Advent Weekday (${d} December)`, 'weekday', purple, 9, 'advent', week);
    return make(`advent-${week}-${short}`, `${day} of the ${ordinal(week)} Week of Advent`, 'weekday', purple, 13, 'advent', week);
  }
  if (n === a.christmas) return make('christmas', 'The Nativity of the Lord (Christmas)', 'solemnity', white, 2, 'christmas', 0);
  if (wd === 0) return make('christmas-octave-sunday', 'Sunday within the Octave of Christmas', 'sunday', white, 6, 'christmas', 0);
  const of = n - a.christmas + 1;
  return make(`christmas-dec-${24 + of}`, `${ordinal(of)} Day within the Octave of Christmas`, 'weekday', white, 9, 'christmas', 0);
}

/** The feasts that move with Easter or Christmas but aren't the season's own day. */
function moveable(a: Anchors, rules: Rules, y: number): [number, Cand][] {
  const make = (key: string, name: string, rank: Rank, prec: number, colours = white): Cand => ({ key, name, title: name, rank, colours, prec, order: 1 });
  const e = a.easter;
  const christmasDay = weekday(a.christmas);
  return [
    [a.jan1, make('mary-mother-of-god', 'Mary, the Holy Mother of God', 'solemnity', 3)],
    [e + 50, make('mary-mother-of-the-church', 'The Blessed Virgin Mary, Mother of the Church', 'memorial', 10)],
    [e + 56, make('trinity', 'The Most Holy Trinity', 'solemnity', 3)],
    [rules.corpusChristiOnSunday ? e + 63 : e + 60, make('corpus-christi', 'The Most Holy Body and Blood of Christ (Corpus Christi)', 'solemnity', 3)],
    [e + 68, make('sacred-heart', 'The Most Sacred Heart of Jesus', 'solemnity', 3)],
    [e + 69, make('immaculate-heart', 'The Immaculate Heart of the Blessed Virgin Mary', 'memorial', 10)],
    [a.advent - 7, make('christ-the-king', 'Our Lord Jesus Christ, King of the Universe', 'solemnity', 3)],
    // The Sunday after Christmas, or 30 December when Christmas is a Sunday.
    [christmasDay === 0 ? dn(y, 12, 30) : a.christmas + 7 - christmasDay, make('holy-family', 'The Holy Family of Jesus, Mary and Joseph', 'feast', 5)],
  ];
}

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ’']/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function fromSaint([, rank, colour, name, of]: Saint, proper: boolean): Cand {
  // An optional memorial is 12 in the Table, but it never takes the day: it's offered (so it's put after weekdays' 13).
  const prec = { S: proper ? 4 : 3, FL: 5, F: proper ? 8 : 7, M: proper ? 11 : 10, m: 14 }[rank];
  const ranks: Record<typeof rank, Rank> = { S: 'solemnity', FL: 'feast', F: 'feast', M: 'memorial', m: 'optional' };
  return { key: slug(name), name: of ? `${name}, ${of}` : name, title: name, rank: ranks[rank], colours: [colour === 'r' ? 'red' : 'white'], prec, order: 2 };
}

const SATURDAY_MARY: Celebration = { key: 'mary-on-saturday', name: 'The Blessed Virgin Mary on Saturday', title: 'The Blessed Virgin Mary on Saturday', rank: 'optional', colours: white };
const ALL_SOULS: Cand = { key: 'all-souls', name: 'The Commemoration of All the Faithful Departed (All Souls)', title: 'All Souls', rank: 'commemoration', colours: ['purple', 'black'], prec: 3, order: 2 };

const strip = ({ prec: _p, order: _o, ...c }: Cand): Celebration => c;
const cycles = ['C', 'A', 'B'] as const;

function buildYear(y: number, calendar: CalendarName): LiturgicalDay[] {
  const rules = RULES[calendar];
  const a = anchors(y, rules);
  const start = a.jan1;
  const length = dn(y + 1, 1, 1) - start;
  const slots = Array.from({ length }, (_, i) => ({ season: seasonDay(start + i, a), cands: [] as Cand[] }));
  const put = (n: number, c: Cand) => slots[n - start]?.cands.push(c);
  for (const { saint, proper } of rules.saints) put(dn(y, Number(saint[0].slice(0, 2)), Number(saint[0].slice(3))), fromSaint(saint, proper));
  put(dn(y, 11, 2), ALL_SOULS);
  for (const [n, c] of moveable(a, rules, y)) put(n, c);

  // Saint Joseph and the Annunciation have their own rules when Holy Week or Easter week takes their day.
  const holy = (n: number) => n >= a.palmSunday && n <= a.easter + 7;
  const move = (key: string, to: (n: number) => number | null) => {
    const i = slots.findIndex((s) => s.cands.some((c) => c.key === key));
    if (i < 0) return;
    const target = to(start + i);
    if (target === null) return;
    const c = slots[i].cands.find((x) => x.key === key)!;
    slots[i].cands = slots[i].cands.filter((x) => x !== c);
    put(target, c);
  };
  move('saint-joseph', (n) => (holy(n) ? a.palmSunday - 1 : null));
  move('the-annunciation-of-the-lord', (n) => (holy(n) ? a.easter + 8 : null));
  // Saint John the Baptist goes to the day before when the Sacred Heart or Corpus Christi takes 24 June (as Rome
  // directed for 2022).
  move('the-nativity-of-saint-john-the-baptist', (n) => (n === a.easter + 68 || n === a.easter + (rules.corpusChristiOnSunday ? 63 : 60) ? n - 1 : null));

  const ranked = (i: number) => [slots[i].season, ...slots[i].cands].sort((p, q) => p.prec - q.prec || p.order - q.order);
  const days: LiturgicalDay[] = [];
  for (let i = 0; i < length; i++) {
    const n = start + i;
    const { season } = slots[i];
    const all = ranked(i);
    const win = all[0];
    // A solemnity that loses its day moves to the next day not taken by a celebration of the first eight ranks.
    for (const c of all.slice(1)) {
      if (c.rank !== 'solemnity' || c === season) continue;
      let j = i + 1;
      while (j < length && ranked(j)[0].prec <= 8) j++;
      if (j < length) slots[j].cands.push(c);
    }
    let options: Celebration[] = [];
    if (win === season && season.prec >= 9) options = all.filter((c) => c.rank === 'memorial' || c.rank === 'optional').map(strip);
    else if (win.rank === 'memorial') options = all.slice(1).filter((c) => c.rank === 'memorial').map(strip);
    // On a free Saturday in Ordinary Time, Our Lady may be remembered (unless a feast of hers is offered already).
    if (win === season && season.season === 'ordinary' && weekday(n) === 6 && !options.some((c) => c.rank === 'memorial' || /Our Lady|Virgin Mary|Name of Mary|Mary Major/.test(c.name))) options.push(SATURDAY_MARY);
    const year = n >= a.advent ? y + 1 : y;
    days.push({ ...strip(win), date: isoOf(n), season: season.season, week: season.week, sundayCycle: cycles[year % 3], weekdayCycle: year % 2 ? 'I' : 'II', ofSeason: season.name, seasonKey: season.key, options });
  }
  return days;
}

const years = new Map<string, LiturgicalDay[]>();

/** The day in the Church's calendar, Nigeria's by default. `date` is "2026-11-29" or a Date (its day on this phone). */
export function liturgicalDay(date: string | Date, calendar: CalendarName = 'nigeria'): LiturgicalDay {
  const [y, m, d] = typeof date === 'string' ? date.split('-').map(Number) : [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  const id = `${calendar}:${y}`;
  let list = years.get(id);
  if (!list) {
    list = buildYear(y, calendar);
    years.set(id, list);
  }
  return list[dn(y, m, d) - dn(y, 1, 1)];
}

/**
 * Which Mass a service on this day and time is: from 4 PM the evening before a Sunday or a solemnity, it's that day's
 * Mass (the Saturday evening Mass, Christmas Eve's Vigil Mass). `vigil` says so.
 */
export function massOf(date: string | Date, time = '', calendar: CalendarName = 'nigeria'): LiturgicalDay & { vigil: boolean } {
  const today = liturgicalDay(date, calendar);
  const hour = Number(time.split(':')[0]);
  if (time && hour >= 16 && today.rank !== 'triduum') {
    const [y, m, d] = today.date.split('-').map(Number);
    const next = liturgicalDay(isoOf(dn(y, m, d) + 1), calendar);
    if (next.rank === 'sunday' || next.rank === 'solemnity') return { ...next, vigil: true };
  }
  return { ...today, vigil: false };
}
