/**
 * The Church of Nigeria (Anglican Communion)'s calendar, worked out for any day, as calendar.ts does the Catholic one
 * (step 4 of the owner's plan, 29 November 2026): the day's name ("Fifth Sunday after Trinity", short "Trinity V"),
 * its rank, the colour, the season, and which of the lectionary's two years it's in.
 *
 * It follows the Church of Nigeria's published lectionaries for 2019, 2020 and 2021 (shared by its parishes) and its
 * calendar on anglican-nig.org: the Prayer Book's year, with Sundays after the Epiphany, the three before Lent
 * (Septuagesima, Sexagesima, Quinquagesima), Sundays after Easter and after Trinity, Ember and Rogation Days, and the
 * Church of Nigeria's holy days (its inauguration with Saint Matthias, Samuel Ajayi Crowther, Independence Day).
 *
 * Nothing changes by hand each year: Easter and Advent fix the moveable days. The Holy Communion readings of a
 * Sunday or holy day are the same every year (the same in the 2019 and 2020 lectionaries); weekdays' and the Morning
 * and Evening Prayer lessons alternate between two years: the lectionary named for an odd year (Advent 2018 to
 * Advent 2019, "2019") and one named for an even year (anglican-readings.ts).
 */
import { dayNumber as dn, easter, isoDay, ordinal, weekdayOf, type Colour } from './calendar';

export type AnglicanRank = 'principal' | 'holy-day' | 'sunday' | 'weekday' | 'observance';
export type AnglicanSeason = 'advent' | 'christmas' | 'epiphany' | 'pre-lent' | 'lent' | 'holy-week' | 'easter' | 'pentecost' | 'trinity';

export interface AnglicanDay {
  date: string;
  /** "trinity-5", "trinity-5-mon", "st-andrew", "ember-lent-wed": for its readings. */
  key: string;
  /** "Fifth Sunday after Trinity". */
  name: string;
  /** For a service's title: the name, or the holy day's. */
  title: string;
  /** The lectionary's own short name, "Trinity V", "Advent II", where it has one. */
  short: string;
  rank: AnglicanRank;
  /** The colour, and any other the Church allows ("red" then "black" on Good Friday); none on Easter Eve. */
  colours: Colour[];
  season: AnglicanSeason;
  /** What else the day is: "Ember Day", "Rogation Day", "Mothering Sunday", "Fathers' Day", or the Sunday a holy day is kept on. */
  also: string[];
  /** The day of the season's key ("trinity-5-mon"), even when a holy day or Ember Day takes its place. */
  seasonKey: string;
  /** The lectionary's year for weekdays and Morning and Evening Prayer: the year it's named for, odd or even. */
  cycle: 'odd' | 'even';
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI', 'XXII', 'XXIII', 'XXIV', 'XXV', 'XXVI', 'XXVII'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT_DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const white: Colour[] = ['white'];
const whiteGold: Colour[] = ['white', 'gold'];
const green: Colour[] = ['green'];
const purple: Colour[] = ['purple'];
const red: Colour[] = ['red'];

/**
 * The holy days, from the Church of Nigeria's calendar and lectionaries: [month-day, key, name, colours, kept on a
 * Sunday]. A holy day on a Sunday moves to the Monday, except those marked to stay (2020: Timothy and Titus, the
 * Presentation, Saint Luke moved; 2019: Saint Matthias and the Epiphany, 2020: All Saints stayed).
 */
const HOLY_DAYS: readonly [string, string, string, Colour[], boolean][] = [
  ['01-01', 'naming', 'The Naming and Circumcision of Jesus Christ', white, true],
  ['01-06', 'epiphany', 'The Epiphany', whiteGold, true],
  ['01-25', 'conversion-of-st-paul', 'The Conversion of Saint Paul, Apostle', ['red', 'white'], false],
  ['01-26', 'timothy-and-titus', 'Saint Timothy and Saint Titus', white, false],
  ['02-02', 'presentation', 'The Presentation of Christ in the Temple', white, false],
  ['02-24', 'st-matthias', 'Saint Matthias, Apostle, and the Inauguration of the Church of Nigeria', red, true],
  ['03-19', 'st-joseph', 'Saint Joseph of Nazareth, Husband of the Blessed Virgin Mary', white, false],
  ['03-25', 'annunciation', 'The Annunciation to the Blessed Virgin Mary', white, false],
  ['04-25', 'st-mark', 'Saint Mark, Evangelist', red, false],
  ['05-01', 'philip-and-james', 'Saint Philip and Saint James, Apostles', red, false],
  ['05-31', 'visitation', 'The Visitation of the Blessed Virgin Mary', white, false],
  ['06-11', 'st-barnabas', 'Saint Barnabas, Apostle', red, false],
  ['06-24', 'john-the-baptist', 'The Nativity of Saint John the Baptist', white, false],
  ['06-29', 'st-peter', 'Saint Peter, Apostle', red, false],
  ['07-03', 'st-thomas', 'Saint Thomas, Apostle', red, false],
  ['07-22', 'mary-magdalene', 'Saint Mary Magdalene', white, false],
  ['07-25', 'st-james', 'Saint James, Apostle', red, false],
  ['08-06', 'transfiguration', 'The Transfiguration of Our Lord', whiteGold, false],
  ['08-24', 'st-bartholomew', 'Saint Bartholomew, Apostle', red, false],
  ['09-08', 'nativity-of-mary', 'The Nativity of the Blessed Virgin Mary', white, false],
  ['09-14', 'holy-cross', 'Holy Cross Day', red, false],
  ['09-21', 'st-matthew', 'Saint Matthew, Apostle and Evangelist', red, false],
  ['09-29', 'michael-and-all-angels', 'Saint Michael and All Angels', white, false],
  ['10-03', 'samuel-ajayi-crowther', 'Samuel Ajayi Crowther, Bishop', white, false],
  ['10-18', 'st-luke', 'Saint Luke, Evangelist', red, false],
  ['10-23', 'james-of-jerusalem', 'Saint James of Jerusalem, Brother of the Lord', red, false],
  ['10-28', 'simon-and-jude', 'Saint Simon and Saint Jude, Apostles', red, false],
  ['11-01', 'all-saints', 'All Saints’ Day', whiteGold, true],
  ['11-02', 'all-souls', 'All Souls’ Day', whiteGold, false],
  ['11-30', 'st-andrew', 'Saint Andrew, Apostle', red, false],
  ['12-26', 'st-stephen', 'Saint Stephen, Deacon and Martyr', red, false],
  ['12-27', 'st-john', 'Saint John, Apostle and Evangelist', white, false],
  ['12-28', 'holy-innocents', 'The Holy Innocents', red, false],
];

/** Days kept on their date that don't move or take a Sunday's place: they're noted instead. */
const OBSERVANCES: readonly [string, string, string, Colour[]][] = [
  ['10-01', 'independence-day', 'Nigeria’s Independence Day', green],
  ['12-31', 'new-years-eve', 'New Year’s Eve', white],
];

const adventOf = (y: number) => {
  const christmas = dn(y, 12, 25);
  return christmas - (weekdayOf(christmas) || 7) - 21;
};

interface Plain {
  key: string;
  name: string;
  short: string;
  rank: AnglicanRank;
  colours: Colour[];
  season: AnglicanSeason;
  also: string[];
}

const plain = (key: string, name: string, short: string, rank: AnglicanRank, colours: Colour[], season: AnglicanSeason, also: string[] = []): Plain => ({ key, name, short, rank, colours, season, also });

/** The season's own day, before any holy day: "Fifth Sunday after Trinity", "Tuesday after Trinity V". */
function seasonDay(n: number, y: number): Plain {
  const e = easter(y);
  const advent = adventOf(y);
  const wd = weekdayOf(n);
  const dayName = DAYS[wd];
  const short = SHORT_DAYS[wd];
  const date = new Date(n * 864e5);
  const month = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  const jan6 = dn(y, 1, 6);
  const epiphany1 = jan6 + 7 - weekdayOf(jan6);
  const septuagesima = e - 63;
  // A Sunday's own name, and its week's days after it.
  const week = (key: string, name: string, shortName: string, colours: Colour[], season: AnglicanSeason, also: string[] = []): Plain =>
    wd === 0 ? plain(key, name, shortName, 'sunday', colours, season, also) : plain(`${key}-${short}`, `${dayName} after ${shortName}`, '', 'weekday', colours, season);

  // Christmas to the Epiphany's week: by the date.
  if (n < epiphany1) {
    if (n < jan6) {
      if (wd === 0 && d >= 2) return plain('christmas-2', 'Second Sunday after Christmas', 'Christmas II', 'sunday', white, 'christmas');
      return plain(`jan-${d}`, `${dayName}, ${d} January`, '', 'weekday', white, 'christmas');
    }
    return plain(`jan-${d}`, `${dayName} after the Epiphany`, '', 'weekday', white, 'epiphany');
  }
  if (n < septuagesima) {
    const k = Math.floor((n - epiphany1) / 7) + 1;
    if (k === 1) return week('epiphany-1', 'First Sunday after the Epiphany (The Baptism of Christ)', 'Epiphany I', wd === 0 ? whiteGold : green, 'epiphany');
    return week(`epiphany-${k}`, `${ordinal(k)} Sunday after the Epiphany`, `Epiphany ${ROMAN[k]}`, green, 'epiphany');
  }
  if (n < e - 46) {
    const k = Math.floor((n - septuagesima) / 7);
    const [key, name, sub] = [
      ['septuagesima', 'Septuagesima', 'Third Sunday before Lent'],
      ['sexagesima', 'Sexagesima', 'Second Sunday before Lent'],
      ['quinquagesima', 'Quinquagesima', 'Sunday next before Lent'],
    ][k];
    return wd === 0 ? plain(key, `${name} (${sub})`, name, 'sunday', green, 'pre-lent') : plain(`${key}-${short}`, `${dayName} after ${name}`, '', 'weekday', green, 'pre-lent');
  }
  if (n < e - 42) return n === e - 46 ? plain('ash-wednesday', 'Ash Wednesday', '', 'principal', purple, 'lent') : plain(`ash-${short}`, `${dayName} after Ash Wednesday`, '', 'weekday', purple, 'lent');
  if (n < e - 7) {
    const k = Math.floor((n - (e - 42)) / 7) + 1;
    const names = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth'];
    if (k === 4) return week('lent-4', 'Fourth Sunday in Lent (Mothering Sunday)', 'Lent IV', wd === 0 ? ['purple', 'rose'] : purple, 'lent', wd === 0 ? ['Mothering Sunday'] : []);
    return week(`lent-${k}`, `${names[k]} Sunday in Lent`, `Lent ${ROMAN[k]}`, purple, 'lent');
  }
  if (n < e) {
    const holy: Record<number, Plain> = {
      0: plain('palm-sunday', 'Palm Sunday (The Sunday of the Passion)', 'Palm Sunday', 'principal', red, 'holy-week'),
      4: plain('maundy-thursday', 'Maundy Thursday', '', 'principal', ['red', 'purple'], 'holy-week'),
      5: plain('good-friday', 'Good Friday', '', 'principal', ['red', 'black'], 'holy-week'),
      6: plain('easter-eve', 'Easter Eve (Holy Saturday)', '', 'principal', [], 'holy-week'),
    };
    return holy[wd] ?? plain(`holy-${short}`, `${dayName} in Holy Week`, '', 'principal', ['red', 'purple'], 'holy-week');
  }
  if (n < e + 7) return wd === 0 ? plain('easter', 'Easter Day', 'Easter Day', 'principal', whiteGold, 'easter') : plain(`easter-week-${short}`, `${dayName} in Easter Week`, '', 'principal', whiteGold, 'easter');
  if (n < e + 42) {
    const k = Math.floor((n - (e + 7)) / 7) + 1;
    if (k === 5) {
      if (wd === 0) return plain('easter-5', 'Fifth Sunday after Easter (Rogation Sunday)', 'Easter V', 'sunday', white, 'easter', ['Rogation Sunday']);
      if (wd <= 3) return plain(`rogation-${short}`, `Rogation ${dayName}`, '', 'weekday', white, 'easter', ['Rogation Day']);
      if (wd === 4) return plain('ascension', 'Ascension Day', 'Ascension Day', 'principal', whiteGold, 'easter');
      return plain(`ascension-${short}`, `${dayName} after Ascension Day`, '', 'weekday', white, 'easter');
    }
    return week(`easter-${k}`, `${ordinal(k)} Sunday after Easter`, `Easter ${ROMAN[k]}`, white, 'easter');
  }
  if (n < e + 49) return week('after-ascension', 'Sunday after Ascension Day', 'Ascension', white, 'easter');
  if (n < e + 56) {
    if (wd === 0) return plain('pentecost', 'Pentecost (Whitsunday)', 'Pentecost', 'principal', red, 'pentecost');
    return plain(`pentecost-${short}`, `${dayName} after Pentecost`, '', 'weekday', white, 'pentecost');
  }
  if (n < advent) {
    const k = Math.floor((n - (e + 56)) / 7);
    if (n >= advent - 7) return week('before-advent', 'Sunday next before Advent (Christ the King)', 'Sunday next before Advent', green, 'trinity');
    if (k === 0) return wd === 0 ? plain('trinity', 'Trinity Sunday', 'Trinity Sunday', 'principal', white, 'trinity', ['Fathers’ Day']) : plain(`trinity-${short}`, `${dayName} after Trinity Sunday`, '', 'weekday', green, 'trinity');
    return week(`trinity-${k}`, `${ordinal(k)} Sunday after Trinity`, `Trinity ${ROMAN[k]}`, green, 'trinity');
  }
  if (month === 12 && d === 24 && wd !== 0) return plain('christmas-eve', 'Christmas Eve', '', 'weekday', ['purple', 'white'], 'advent');
  if (n < dn(y, 12, 25)) {
    const k = Math.floor((n - advent) / 7) + 1;
    if (k === 1) return wd === 0 ? plain('advent-1', 'Advent Sunday', 'Advent Sunday', 'sunday', purple, 'advent') : plain(`advent-1-${short}`, `${dayName} after Advent Sunday`, '', 'weekday', purple, 'advent');
    const names = ['', '', 'Second', 'Third', 'Fourth'];
    return week(`advent-${k}`, `${names[k]} Sunday in Advent`, `Advent ${ROMAN[k]}`, wd === 0 && k === 3 ? ['purple', 'rose'] : purple, 'advent');
  }
  if (d === 25) return plain('christmas', 'Christmas Day', 'Christmas Day', 'principal', whiteGold, 'christmas');
  if (wd === 0) return plain('christmas-1', 'First Sunday after Christmas', 'Christmas I', 'sunday', white, 'christmas');
  return plain(`dec-${d}`, `${dayName}, ${d} December`, '', 'weekday', white, 'christmas');
}

/** The Ember Days: the Wednesday, Friday and Saturday after Saint Lucy (13 December), Lent I, Pentecost and Holy Cross Day. */
function emberDays(y: number): Map<number, string> {
  const e = easter(y);
  const after = (n: number) => n + ((3 - weekdayOf(n) + 7) % 7 || 7);
  const out = new Map<number, string>();
  for (const [which, wed] of [
    ['lent', e - 42 + 3],
    ['pentecost', e + 49 + 3],
    ['september', after(dn(y, 9, 14))],
    ['advent', after(dn(y, 12, 13))],
  ] as [string, number][]) {
    out.set(wed, `ember-${which}-wed`);
    out.set(wed + 2, `ember-${which}-fri`);
    out.set(wed + 3, `ember-${which}-sat`);
  }
  return out;
}

function buildYear(y: number): AnglicanDay[] {
  const start = dn(y, 1, 1);
  const length = dn(y + 1, 1, 1) - start;
  const e = easter(y);
  const advent = adventOf(y);
  const days = Array.from({ length }, (_, i) => seasonDay(start + i, y));
  const holy = new Map<number, (typeof HOLY_DAYS)[number]>();
  // A day a holy day can't be kept on: another holy day's, a principal day (Ash Wednesday, Ascension Day...), or a
  // Sunday, unless the holy day stays on Sundays. Each is first put on its own date; one that can't be moves to the
  // next free day after the others are placed (2020: Saint John, on a Sunday, to 29 December, past the Holy
  // Innocents on the 28th).
  const blocked = (n: number, staysOnSunday: boolean) => holy.has(n) || days[n - start]?.rank === 'principal' || (weekdayOf(n) === 0 && !staysOnSunday);
  const moving: [number, (typeof HOLY_DAYS)[number]][] = [];
  for (const entry of HOLY_DAYS) {
    const n = dn(y, Number(entry[0].slice(0, 2)), Number(entry[0].slice(3)));
    // In Holy Week or Easter Week, to the Monday after the First Sunday after Easter (Saint Mark in 2019).
    if (n >= e - 7 && n < e + 7) moving.push([e + 8, entry]);
    else if (blocked(n, entry[4])) moving.push([n + 1, entry]);
    else holy.set(n, entry);
  }
  for (let [n, entry] of moving) {
    while (blocked(n, entry[4])) n += 1;
    holy.set(n, entry);
  }
  const embers = emberDays(y);
  const out: AnglicanDay[] = [];
  for (let i = 0; i < length; i++) {
    const n = start + i;
    const season = days[i];
    const date = new Date(n * 864e5);
    const md = `${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
    const bookYear = n >= advent ? y + 1 : y;
    const base = { date: isoDay(n), seasonKey: season.key, cycle: (bookYear % 2 ? 'odd' : 'even') as AnglicanDay['cycle'] };
    const also = [...season.also];
    const ember = embers.get(n);
    const h = holy.get(n);
    const observance = OBSERVANCES.find((o) => o[0] === md);
    if (h) {
      const moved = `${h[0]}` !== md;
      if (season.rank === 'sunday') also.unshift(season.name);
      if (ember) also.push('Ember Day');
      out.push({ ...base, key: h[1], name: moved ? `${h[2]} (transferred)` : h[2], title: h[2].split(',')[0], short: '', rank: h[1] === 'naming' || h[1] === 'epiphany' || h[1] === 'all-saints' ? 'principal' : 'holy-day', colours: h[3], season: season.season, also });
      continue;
    }
    if (ember && season.rank === 'weekday') {
      out.push({ ...base, key: ember, name: `Ember Day (${season.name})`, title: 'Ember Day', short: '', rank: 'weekday', colours: season.colours, season: season.season, also: ['Ember Day'] });
      continue;
    }
    if (observance && season.rank === 'weekday') {
      out.push({ ...base, key: observance[1], name: observance[2], title: observance[2], short: '', rank: 'observance', colours: observance[3], season: season.season, also });
      continue;
    }
    if (observance) also.push(observance[2]);
    out.push({ ...base, key: season.key, name: season.name, title: season.name, short: season.short, rank: season.rank, colours: season.colours, season: season.season, also });
  }
  return out;
}

const years = new Map<number, AnglicanDay[]>();

/** The day in the Church of Nigeria's calendar. `date` is "2026-11-29" or a Date (its day on this phone). */
export function anglicanDay(date: string | Date): AnglicanDay {
  const [y, m, d] = typeof date === 'string' ? date.split('-').map(Number) : [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  let list = years.get(y);
  if (!list) {
    list = buildYear(y);
    years.set(y, list);
  }
  return list[dn(y, m, d) - dn(y, 1, 1)];
}
