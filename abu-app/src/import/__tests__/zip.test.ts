import { describe, expect, it } from '@jest/globals';
import { strFromU8, strToU8, zipSync } from 'fflate';

import { isZip, zipEntries, zipFile } from '../zip';

const blob = (b: Uint8Array) => new Blob([b.slice().buffer as ArrayBuffer]);

describe('reading a zip a file at a time', () => {
  const big = strToU8('d :r :m :f | '.repeat(5000));
  const zip = zipSync(
    {
      'WhatsApp Chat - Choir/WhatsApp Chat - Choir.txt': strToU8('30/11/2026, 10:01 - Ada: here are the sheets'),
      'WhatsApp Chat - Choir/00000012-Ave Maria.pdf': [strToU8('%PDF-1.4 stored'), { level: 0 }],
      'WhatsApp Chat - Choir/Gloria.mxl': [big, { level: 9 }],
      'WhatsApp Chat - Choir/empty/': new Uint8Array(0),
    },
    { comment: 'exported' },
  );
  it('lists its files, not its folders', async () => {
    const list = await zipEntries(blob(zip));
    expect(list.map((e) => [e.name, e.method, e.size])).toEqual([
      ['WhatsApp Chat - Choir/WhatsApp Chat - Choir.txt', 8, 44],
      ['WhatsApp Chat - Choir/00000012-Ave Maria.pdf', 0, 15],
      ['WhatsApp Chat - Choir/Gloria.mxl', 8, big.length],
    ]);
  });
  it('unpacks one file, stored or deflated', async () => {
    const b = blob(zip);
    const list = await zipEntries(b);
    expect(strFromU8(await zipFile(b, list[1]))).toBe('%PDF-1.4 stored');
    expect(await zipFile(b, list[2])).toEqual(big);
  });
  it('knows a zip from another file, and says when it can’t open one', async () => {
    expect(await isZip(blob(zip))).toBe(true);
    expect(await isZip(blob(strToU8('%PDF-1.4')))).toBe(false);
    await expect(zipEntries(blob(strToU8('not a zip at all, just text')))).rejects.toThrow('This isn’t a zip SolfaScores can open.');
  });
});
