import { describe, expect, it } from '@jest/globals';

import { liturgicalDay, massOf } from '../calendar';
import { readingsFor, type MassReadings, type ReadingsData } from '../readings';

const data = require('../../../public/liturgy/readings.json') as ReadingsData;

const refs = (r: MassReadings) => Object.fromEntries(r.readings.map((x) => [x.part, x.refs.join(' or ')]));
const at = (date: string, time = '09:00') => {
  const day = massOf(date, time);
  return readingsFor(day, data, { vigil: day.vigil, time });
};

describe('Sundays and feasts', () => {
  it('reads the First Sunday of Advent, Year B', () => {
    expect(refs(at('2026-11-29'))).toEqual({
      R1: 'Isaiah 63:16b-17; 64:1, 3b-8',
      Ps: 'Psalm 80:1ac, 2b, 14-15, 17-18',
      R2: '1 Corinthians 1:3-9',
      Acc: 'Psalm 85:7',
      Gos: 'Mark 13:33-37',
    });
  });

  it('follows the Sunday year', () => {
    expect(refs(at('2025-11-30')).Gos).toBe('Matthew 24:37-44');
    expect(refs(at('2027-11-28')).Gos).toBe('Luke 21:25-28, 34-36');
    expect(refs(at('2026-11-22')).Gos).toBe('Matthew 25:31-46');
  });

  it('gives a Saturday evening Mass the Sunday’s readings', () => {
    expect(refs(at('2026-12-05', '18:00')).Gos).toBe('Mark 1:1-8');
  });

  it('has Palm Sunday’s procession and the Passion', () => {
    const r = refs(at('2027-03-21'));
    expect(r.Proc).toBe('Mark 11:1-10 or John 12:12-16');
    expect(r.Gos).toBe('Mark 14:1-15:47 or Mark 15:1-39');
  });

  it('has Pentecost’s sequence and its Vigil Mass', () => {
    expect(refs(at('2027-05-16')).Seq).toBe('Veni, Sancte Spiritus');
    expect(at('2027-05-15', '18:00')).toMatchObject({ mass: 'Vigil Mass' });
    expect(refs(at('2027-05-15', '18:00')).Gos).toBe('John 7:37-39');
  });

  it('tells Christmas’s four Masses apart by the time', () => {
    expect(at('2026-12-24', '18:00').mass).toBe('Vigil Mass');
    expect(refs(at('2026-12-24', '18:00')).Gos).toBe('Matthew 1:1-25 or Matthew 1:18-25');
    expect(at('2026-12-24', '23:00').mass).toBe('Mass during the Night');
    expect(refs(at('2026-12-25', '00:00')).Gos).toBe('Luke 2:1-14');
    expect(at('2026-12-25', '06:30').mass).toBe('Mass at Dawn');
    expect(at('2026-12-25', '10:00').mass).toBe('Mass during the Day');
    expect(refs(at('2026-12-25', '10:00')).Gos).toBe('John 1:1-18 or John 1:1-5, 9-14');
  });

  it('lists the Easter Vigil’s readings in turn', () => {
    const r = at('2027-03-27', '20:00');
    expect(r.mass).toBe('The Easter Vigil');
    expect(r.readings.map((x) => x.label).slice(0, 4)).toEqual(['Reading 1', 'Psalm', 'Reading 2', 'Psalm']);
    expect(refs(r).V8).toBe('Romans 6:3-11');
    expect(refs(r).Gos).toBe('Mark 16:1-7');
  });

  it('reads a saint’s feast, and a Nigerian feast from its Common', () => {
    expect(refs(at('2026-11-30')).Gos).toBe('Matthew 4:18-22');
    expect(refs(at('2026-10-01'))).toEqual({ Common: 'the Blessed Virgin Mary' });
    expect(refs(at('2027-03-17')).Gos).toBe('Luke 5:1-11');
  });
});

describe('weekdays and memorials', () => {
  it('reads a weekday in Ordinary Time by the weekday year', () => {
    expect(refs(at('2027-02-08'))).toEqual({ R1: 'Genesis 1:1-19', Ps: 'Psalm 104:1-2, 5-6, 10-12, 24, 35c', Acc: 'Matthew 4:23', Gos: 'Mark 6:53-56' });
    expect(refs(at('2026-02-09')).R1).toBe('1 Kings 8:1-7, 9-13');
  });

  it('reads Advent’s Monday in Year A from its own first reading', () => {
    expect(refs(at('2025-12-01')).R1).toBe('Isaiah 4:2-6');
    expect(refs(at('2026-11-30', '06:00')).Gos).toBe('Matthew 4:18-22');
  });

  it('gives a memorial the weekday’s readings, with the saint’s offered', () => {
    const r = at('2027-01-21');
    expect(r.readings.find((x) => x.part === 'Gos')?.refs).toEqual(['Mark 3:7-12']);
    expect(r.saint?.title).toBe('Saint Agnes');
    expect(r.saint?.readings.find((x) => x.part === 'Common')?.refs).toEqual(['martyrs or virgins']);
  });
});

describe('every day from 2025 to 2035', () => {
  it('has a Gospel, or a Common to take the Mass from', () => {
    const missing: string[] = [];
    for (let n = Date.UTC(2025, 0, 1) / 864e5; n < Date.UTC(2036, 0, 1) / 864e5; n++) {
      const date = new Date(n * 864e5).toISOString().slice(0, 10);
      const r = readingsFor(liturgicalDay(date), data);
      if (!r.readings.some((x) => x.part === 'Gos' || x.part === 'Common')) missing.push(`${date} ${liturgicalDay(date).name}`);
    }
    expect(missing).toEqual([]);
  });
});
