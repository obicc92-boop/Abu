import { describe, expect, it } from '@jest/globals';

import { anglicanDay } from '../anglican';
import { anglicanLine, anglicanNotes, anglicanReadings, anglicanTags, type AnglicanData } from '../anglican-readings';
import { churchDayFor } from '../church-day';

const data = require('../../../public/liturgy/anglican.json') as AnglicanData;
const day = anglicanDay;
const iso = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10);

describe('the Church of Nigeria’s year, 2026 to 2027', () => {
  it.each([
    ['2026-11-29', 'Advent Sunday', 'Purple'],
    ['2026-12-13', 'Third Sunday in Advent', 'Advent III · Purple or rose'],
    ['2026-12-25', 'Christmas Day', 'White or gold'],
    ['2026-12-27', 'First Sunday after Christmas', 'Christmas I · White'],
    ['2026-12-29', 'Saint John, Apostle and Evangelist (transferred)', 'Holy day · White'],
    ['2027-01-01', 'The Naming and Circumcision of Jesus Christ', 'White'],
    ['2027-01-03', 'Second Sunday after Christmas', 'Christmas II · White'],
    ['2027-01-06', 'The Epiphany', 'White or gold'],
    ['2027-01-10', 'First Sunday after the Epiphany (The Baptism of Christ)', 'Epiphany I · White or gold'],
    ['2027-01-24', 'Septuagesima (Third Sunday before Lent)', 'Green'],
    ['2027-02-10', 'Ash Wednesday', 'Purple'],
    ['2027-03-07', 'Fourth Sunday in Lent (Mothering Sunday)', 'Lent IV · Purple or rose'],
    ['2027-03-21', 'Palm Sunday (The Sunday of the Passion)', 'Red'],
    ['2027-03-26', 'Good Friday', 'Red or black'],
    ['2027-03-27', 'Easter Eve (Holy Saturday)', 'No colour'],
    ['2027-03-28', 'Easter Day', 'White or gold'],
    ['2027-04-05', 'The Annunciation to the Blessed Virgin Mary (transferred)', 'Holy day · White'],
    ['2027-05-02', 'Fifth Sunday after Easter (Rogation Sunday)', 'Easter V · White'],
    ['2027-05-03', 'Rogation Monday', 'White'],
    ['2027-05-06', 'Ascension Day', 'White or gold'],
    ['2027-05-16', 'Pentecost (Whitsunday)', 'Red'],
    ['2027-05-23', 'Trinity Sunday', 'White'],
    ['2027-08-01', 'Tenth Sunday after Trinity', 'Trinity X · Green'],
    ['2027-10-01', 'Nigeria’s Independence Day', 'Green'],
    ['2027-10-04', 'Samuel Ajayi Crowther, Bishop (transferred)', 'Holy day · White'],
    ['2027-11-21', 'Sunday next before Advent (Christ the King)', 'Green'],
  ])('%s is %s', (date, name, line) => {
    expect(day(date).name).toBe(name);
    expect(anglicanLine(day(date))).toBe(line);
  });

  it('says what else a day is', () => {
    expect(anglicanNotes(day('2027-05-23'))).toBe('Also: Fathers’ Day');
    expect(anglicanNotes(day('2027-03-07'))).toBe('');
    expect(day('2027-05-19')).toMatchObject({ key: 'ember-pentecost-wed', name: 'Ember Day (Wednesday after Pentecost)' });
  });

  it('starts the lectionary’s year at Advent, odd or even', () => {
    expect(day('2026-11-28').cycle).toBe('even');
    expect(day('2026-11-29').cycle).toBe('odd');
  });
});

describe('as the Church of Nigeria’s lectionaries for 2019 to 2021 printed them', () => {
  it('moves a holy day off a Sunday to the Monday, past another holy day', () => {
    expect(day('2020-01-27').key).toBe('timothy-and-titus');
    expect(day('2020-02-03').key).toBe('presentation');
    expect(day('2020-10-19').key).toBe('st-luke');
    expect(day('2019-09-09').key).toBe('nativity-of-mary');
    expect(day('2020-12-27').key).toBe('christmas-1');
    expect(day('2020-12-28').key).toBe('holy-innocents');
    expect(day('2020-12-29').key).toBe('st-john');
  });

  it('moves one off Pentecost, and out of Easter Week to the Monday after Easter I', () => {
    expect(day('2020-06-01').key).toBe('visitation');
    expect(day('2019-04-29').key).toBe('st-mark');
  });

  it('keeps Saint Matthias (the Church of Nigeria’s inauguration) and All Saints on a Sunday', () => {
    expect(day('2019-02-24')).toMatchObject({ key: 'st-matthias', also: ['Sexagesima (Second Sunday before Lent)'] });
    expect(day('2020-11-01')).toMatchObject({ key: 'all-saints', also: ['Twenty-First Sunday after Trinity'] });
    expect(day('2019-01-06').key).toBe('epiphany');
  });

  it('keeps the Ember Days', () => {
    expect(['2018-12-19', '2019-03-13', '2019-06-12', '2019-09-18'].map((d) => day(d).key)).toEqual(['ember-advent-wed', 'ember-lent-wed', 'ember-pentecost-wed', 'ember-september-wed']);
  });
});

describe('Holy Communion readings', () => {
  it('reads Advent Sunday’s, the same every year', () => {
    expect(anglicanReadings(day('2026-11-29'), data).map((r) => [r.label, r.refs.join(' or ')])).toEqual([
      ['Psalm', 'Psalm 122'],
      ['Old Testament', 'Isaiah 2:1-5'],
      ['Epistle', 'Romans 13:8-14'],
      ['Gospel', 'Matthew 24:36-44'],
    ]);
    expect(anglicanReadings(day('2027-03-21'), data).find((r) => r.part === 'R1')?.refs).toEqual(['Zechariah 9:9-12', 'Isaiah 50:4-9a']);
    expect(anglicanReadings(day('2027-03-28'), data)[0].refs).toEqual(['The Easter Anthem']);
  });

  it('has none for an ordinary weekday, whose readings change each year', () => {
    expect(anglicanReadings(day('2027-08-03'), data)).toEqual([]);
  });

  it('has them for every Sunday and holy day from 2025 to 2035 but Trinity XXIV to XXVI', () => {
    const missing = new Set<string>();
    for (let n = Date.UTC(2025, 0, 1) / 864e5; n < Date.UTC(2036, 0, 1) / 864e5; n++) {
      const d = day(iso(n));
      if (d.rank !== 'weekday' && d.rank !== 'observance' && !anglicanReadings(d, data).some((r) => r.part === 'Gos')) missing.add(d.key);
    }
    expect([...missing].sort()).toEqual(['trinity-24', 'trinity-25', 'trinity-26']);
  });
});

describe('every day from 1990 to 2100', () => {
  it('has a name, and each holy day falls once a year', () => {
    for (let y = 1990; y <= 2100; y++) {
      const seen = new Map<string, number>();
      for (let n = Date.UTC(y, 0, 1) / 864e5; n < Date.UTC(y + 1, 0, 1) / 864e5; n++) {
        const d = day(iso(n));
        if (!d.name || d.date !== iso(n)) throw new Error(`${iso(n)}: ${JSON.stringify(d)}`);
        if (new Date(n * 864e5).getUTCDay() === 0 && d.rank === 'weekday') throw new Error(`${iso(n)} is a Sunday: ${d.name}`);
        if (d.rank === 'holy-day') seen.set(d.key, (seen.get(d.key) ?? 0) + 1);
      }
      const twice = [...seen].filter(([, k]) => k !== 1);
      if (seen.size < 28 || twice.length) throw new Error(`${y}: ${seen.size} holy days, ${JSON.stringify(twice)}`);
    }
  });
});

describe('a service for the group', () => {
  it('is the Anglican day for an Anglican choir, the Catholic one for a Catholic choir, and none otherwise', () => {
    expect(churchDayFor('anglican', 'service', '2026-11-29')).toMatchObject({ name: 'Advent Sunday', title: 'Advent Sunday', tags: ['Advent'], vigil: false });
    expect(churchDayFor('anglican', 'service', '2027-03-25', '18:00')).toMatchObject({ name: 'Maundy Thursday', vigil: false });
    expect(churchDayFor('catholic', 'service', '2026-12-05', '18:00')).toMatchObject({ name: 'Second Sunday of Advent', vigil: true });
    expect(churchDayFor('anglican', 'rehearsal', '2026-11-29')).toBeNull();
    expect(churchDayFor('pentecostal', 'service', '2026-11-29')).toBeNull();
    expect(anglicanTags(day('2027-03-25'))).toEqual(['Lent']);
    expect(anglicanTags(day('2027-04-05'))).toEqual(['Marian', 'Easter']);
  });
});
