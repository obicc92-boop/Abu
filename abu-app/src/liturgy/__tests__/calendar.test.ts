import { describe, expect, it } from '@jest/globals';

import { easter, liturgicalDay, massOf, ordinal } from '../calendar';
import { colourText, dayLine, readingYear, tagsForDay } from '../words';

const day = (date: string, calendar: 'nigeria' | 'general' = 'nigeria') => liturgicalDay(date, calendar);
const iso = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10);

describe('Easter and the words', () => {
  it('finds Easter Sunday', () => {
    expect(['2024', '2025', '2026', '2027', '2038', '2285'].map((y) => iso(easter(Number(y))))).toEqual(['2024-03-31', '2025-04-20', '2026-04-05', '2027-03-28', '2038-04-25', '2285-03-22']);
  });

  it('writes the weeks out', () => {
    expect([1, 3, 12, 20, 21, 29, 30, 34].map(ordinal)).toEqual(['First', 'Third', 'Twelfth', 'Twentieth', 'Twenty-First', 'Twenty-Ninth', 'Thirtieth', 'Thirty-Fourth']);
  });
});

describe('the colleague’s example', () => {
  it('29 November 2026 is the First Sunday of Advent, Year B, in purple', () => {
    const d = day('2026-11-29');
    expect(d).toMatchObject({ name: 'First Sunday of Advent', rank: 'sunday', colours: ['purple'], season: 'advent', week: 1, sundayCycle: 'B', weekdayCycle: 'I' });
    expect(dayLine(d)).toBe('Year B · Purple');
  });

  it('the day before is still Year A, the last week of Ordinary Time', () => {
    const d = day('2026-11-28');
    expect(d).toMatchObject({ name: 'Saturday of the Thirty-Fourth Week in Ordinary Time', sundayCycle: 'A', weekdayCycle: 'II', colours: ['green'] });
    expect(d.options.map((o) => o.title)).toEqual(['The Blessed Virgin Mary on Saturday']);
    expect(day('2026-11-22').name).toBe('Our Lord Jesus Christ, King of the Universe');
  });
});

describe('the seasons', () => {
  it.each([
    ['2026-12-13', 'Third Sunday of Advent (Gaudete Sunday)', ['rose', 'purple']],
    ['2026-12-17', 'Advent Weekday (17 December)', ['purple']],
    ['2026-12-25', 'The Nativity of the Lord (Christmas)', ['white']],
    ['2026-12-27', 'The Holy Family of Jesus, Mary and Joseph', ['white']],
    ['2026-12-29', 'Fifth Day within the Octave of Christmas', ['white']],
    ['2027-01-01', 'Mary, the Holy Mother of God', ['white']],
    ['2027-01-24', 'Third Sunday in Ordinary Time (Sunday of the Word of God)', ['green']],
    ['2027-02-10', 'Ash Wednesday', ['purple']],
    ['2027-02-11', 'Thursday after Ash Wednesday', ['purple']],
    ['2027-03-07', 'Fourth Sunday of Lent (Laetare Sunday)', ['rose', 'purple']],
    ['2027-03-21', 'Palm Sunday of the Passion of the Lord', ['red']],
    ['2027-03-22', 'Monday of Holy Week', ['purple']],
    ['2027-03-25', 'Holy Thursday: the Evening Mass of the Lord’s Supper', ['white']],
    ['2027-03-26', 'Good Friday of the Passion of the Lord', ['red']],
    ['2027-03-28', 'Easter Sunday of the Resurrection of the Lord', ['white']],
    ['2027-03-29', 'Monday within the Octave of Easter', ['white']],
    ['2027-04-04', 'Second Sunday of Easter (Divine Mercy Sunday)', ['white']],
    ['2027-05-16', 'Pentecost Sunday', ['red']],
    ['2027-05-23', 'The Most Holy Trinity', ['white']],
    ['2027-11-02', 'The Commemoration of All the Faithful Departed (All Souls)', ['purple', 'black']],
  ])('%s is %s', (date, name, colours) => {
    expect(day(date)).toMatchObject({ name, colours });
  });

  it('counts Ordinary Time back from Advent after Pentecost', () => {
    expect(day('2026-05-26').ofSeason).toBe('Tuesday of the Eighth Week in Ordinary Time');
    expect(day('2026-11-15').name).toBe('Thirty-Third Sunday in Ordinary Time');
  });
});

describe('Nigeria', () => {
  it('keeps the Epiphany on the Sunday from 2 to 8 January, and the Baptism the Sunday after, or the Monday', () => {
    expect(day('2027-01-03').name).toBe('The Epiphany of the Lord');
    expect(day('2027-01-04').name).toBe('Monday after the Epiphany');
    expect(day('2027-01-10').name).toBe('The Baptism of the Lord');
    expect(day('2027-01-11').name).toBe('Monday of the First Week in Ordinary Time');
    // 2029: the Epiphany on Sunday 7 January, so the Baptism is on Monday 8.
    expect(day('2029-01-07').name).toBe('The Epiphany of the Lord');
    expect(day('2029-01-08').name).toBe('The Baptism of the Lord');
    expect(day('2029-01-14').name).toBe('Second Sunday in Ordinary Time');
    // The general calendar keeps 6 January.
    expect(day('2027-01-06', 'general').name).toBe('The Epiphany of the Lord');
    expect(day('2027-01-03', 'general').name).toBe('Second Sunday after the Nativity of the Lord');
  });

  it('keeps Corpus Christi on Sunday and the Ascension on Thursday', () => {
    expect(day('2027-05-30').name).toBe('The Most Holy Body and Blood of Christ (Corpus Christi)');
    expect(day('2027-05-27', 'general').name).toBe('The Most Holy Body and Blood of Christ (Corpus Christi)');
    expect(day('2026-05-14').name).toBe('The Ascension of the Lord');
    expect(day('2026-05-17').name).toBe('Seventh Sunday of Easter');
  });

  it('has its own feasts, and moves the saints they displace', () => {
    expect(day('2026-10-01')).toMatchObject({ name: 'Our Lady, Queen of Nigeria', rank: 'solemnity' });
    expect(day('2026-10-03').title).toBe('Saint Thérèse of the Child Jesus');
    expect(day('2026-10-01', 'general').title).toBe('Saint Thérèse of the Child Jesus');
    expect(day('2027-01-20')).toMatchObject({ title: 'Blessed Cyprian Michael Iwene Tansi', rank: 'feast' });
    expect(day('2026-01-19').options.map((o) => o.title)).toEqual(['Saint Fabian', 'Saint Sebastian']);
    expect(day('2027-03-17')).toMatchObject({ title: 'Saint Patrick', rank: 'feast', season: 'lent' });
    expect(day('2026-04-30')).toMatchObject({ name: 'Our Lady, Mother of Africa', rank: 'feast' });
    expect(day('2026-11-06').name).toBe('All Saints of Africa');
    // Our Lady, Queen of Nigeria on a Sunday takes it.
    expect(day('2028-10-01').name).toBe('Our Lady, Queen of Nigeria');
  });
});

describe('days that move', () => {
  it('moves a solemnity off a Sunday of Advent or Lent to the Monday', () => {
    expect(day('2024-12-08').name).toBe('Second Sunday of Advent');
    expect(day('2024-12-09').name).toBe('The Immaculate Conception of the Blessed Virgin Mary');
    expect(day('2012-03-26').name).toBe('The Annunciation of the Lord');
    expect(day('2017-03-20').title).toBe('Saint Joseph');
  });

  it('moves Saint Joseph out of Holy Week to the Saturday before it, ahead of Saint Patrick', () => {
    expect(day('2035-03-19').name).toBe('Monday of Holy Week');
    expect(day('2035-03-17').title).toBe('Saint Joseph');
  });

  it('moves the Annunciation out of Holy Week and Easter week to the Monday after Divine Mercy Sunday', () => {
    expect(day('2027-03-25').name).toBe('Holy Thursday: the Evening Mass of the Lord’s Supper');
    expect(day('2027-04-05').name).toBe('The Annunciation of the Lord');
  });

  it('moves Saint John the Baptist to 23 June when the Sacred Heart takes his day', () => {
    expect(day('2022-06-24', 'general').name).toBe('The Most Sacred Heart of Jesus');
    expect(day('2022-06-23', 'general').name).toBe('The Nativity of Saint John the Baptist');
  });

  it('keeps the Holy Family on 30 December when Christmas is a Sunday', () => {
    expect(day('2022-12-30').name).toBe('The Holy Family of Jesus, Mary and Joseph');
  });
});

describe('what may be kept instead', () => {
  it('offers optional memorials on weekdays, and memorials in Lent', () => {
    const d = day('2026-10-09');
    expect(d.name).toBe('Friday of the Twenty-Seventh Week in Ordinary Time');
    expect(d.options.map((o) => o.title)).toEqual(['Saint Denis and companions', 'Saint John Leonardi', 'Saint John Henry Newman']);
    expect(day('2026-02-23')).toMatchObject({ name: 'Monday of the First Week of Lent', options: [expect.objectContaining({ title: 'Saint Polycarp', rank: 'memorial' })] });
  });

  it('keeps an obligatory memorial, with a second one offered', () => {
    const d = day('2026-06-13');
    expect(d).toMatchObject({ name: 'The Immaculate Heart of the Blessed Virgin Mary', rank: 'memorial' });
    expect(d.options.map((o) => o.title)).toEqual(['Saint Anthony of Padua']);
  });
});

describe('a Mass in the evening', () => {
  it('is the next day’s Mass from 4 PM before a Sunday or solemnity', () => {
    expect(massOf('2026-12-05', '18:00')).toMatchObject({ name: 'Second Sunday of Advent', vigil: true });
    expect(massOf('2026-12-05', '09:00')).toMatchObject({ name: 'Saturday of the First Week of Advent', vigil: false });
    expect(massOf('2026-12-24', '20:00')).toMatchObject({ name: 'The Nativity of the Lord (Christmas)', vigil: true });
    expect(massOf('2027-03-27', '20:00')).toMatchObject({ name: 'Holy Saturday and the Easter Vigil', vigil: false });
    expect(massOf('2026-12-05')).toMatchObject({ vigil: false });
  });
});

describe('the words under the name', () => {
  it('gives the year where the readings change with it', () => {
    expect(dayLine(day('2026-11-30'))).toBe('Feast · Red');
    expect(dayLine(day('2027-01-21'))).toBe('Memorial · Year I · Red');
    expect(dayLine(day('2027-01-19'))).toBe('Year I · Green');
    expect(dayLine(day('2026-12-08'))).toBe('Solemnity · White');
    expect(dayLine(day('2027-05-23'))).toBe('Solemnity · Year B · White');
    expect(readingYear(day('2026-12-01'))).toBe('');
    expect(colourText(['purple', 'black'])).toBe('Purple or black');
  });
});

describe('songs for the day', () => {
  it('suggests the season’s tag, Marian for Our Lady, and nothing of its own in Ordinary Time', () => {
    expect(tagsForDay(day('2026-11-29'))).toEqual(['Advent']);
    expect(tagsForDay(day('2026-12-08'))).toEqual(['Marian', 'Advent']);
    expect(tagsForDay(day('2026-12-25'))).toEqual(['Christmas']);
    expect(tagsForDay(day('2027-03-26'))).toEqual(['Lent']);
    expect(tagsForDay(day('2027-03-27'))).toEqual(['Easter']);
    expect(tagsForDay(day('2027-05-16'))).toEqual(['Pentecost', 'Easter']);
    expect(tagsForDay(day('2026-10-01'))).toEqual(['Marian']);
    expect(tagsForDay(day('2026-07-29'))).toEqual([]);
    expect(tagsForDay(day('2027-01-17'))).toEqual([]);
  });
});

describe('every day from 1990 to 2100', () => {
  it('has a name, a colour, and a Sunday is never a plain weekday', () => {
    for (let y = 1990; y <= 2100; y++) {
      for (let n = Date.UTC(y, 0, 1) / 864e5; n < Date.UTC(y + 1, 0, 1) / 864e5; n++) {
        const d = day(iso(n));
        if (!d.name || !d.colours.length || d.date !== iso(n)) throw new Error(`${iso(n)}: ${JSON.stringify(d)}`);
        if (new Date(n * 864e5).getUTCDay() === 0 && ['weekday', 'memorial', 'optional'].includes(d.rank)) throw new Error(`${iso(n)} is a Sunday: ${d.name}`);
      }
    }
  });
});
