import { describe, expect, it } from '@jest/globals';

import { kindOf, madeUpName, pageOf, sortIntoSongs, type InFile } from '../sort';

const f = (path: string, size = 200_000, type = ''): InFile => ({ name: path.split('/').pop()!, path, type, size });
const titles = (files: InFile[]) => sortIntoSongs(files).songs.map((s) => [s.title, s.kind, s.files.map((i) => files[i].name)]);

describe('files into songs', () => {
  it('makes a song of each PDF and each photo with a name a phone gave it', () => {
    const files = [f('IMG-20261201-WA0013.jpg'), f('Ave Maria.pdf'), f('IMG-20261201-WA0012.jpg')];
    expect(titles(files)).toEqual([
      ['Ave Maria', 'pdf', ['Ave Maria.pdf']],
      ['IMG-20261201-WA0012', 'photos', ['IMG-20261201-WA0012.jpg']],
      ['IMG-20261201-WA0013', 'photos', ['IMG-20261201-WA0013.jpg']],
    ]);
  });
  it('joins photos whose names say they are pages of one song, in page order', () => {
    const files = [f('Choir/Ave Maria page 2.jpg'), f('Choir/Ave Maria.jpg'), f('Choir/Ave Maria page 3.jpg'), f('Choir/Gloria (1).png'), f('Choir/Gloria (2).png')];
    expect(titles(files)).toEqual([
      ['Ave Maria', 'photos', ['Ave Maria.jpg', 'Ave Maria page 2.jpg', 'Ave Maria page 3.jpg']],
      ['Gloria', 'photos', ['Gloria (1).png', 'Gloria (2).png']],
    ]);
  });
  it('doesn’t take a number in a title for a page', () => {
    const files = [f('Psalm 23.jpg'), f('Psalm 24.jpg'), f('Worship 2.jpg'), f('Worship 3.jpg')];
    expect(sortIntoSongs(files).songs).toHaveLength(4);
    expect(pageOf('Worship 2.jpg')).toBeNull();
    expect(pageOf('Ave Maria_p2.jpeg')).toEqual({ base: 'Ave Maria', page: 2 });
  });
  it('keeps pages in their own folder', () => {
    const files = [f('A/Gloria page 1.jpg'), f('B/Gloria page 2.jpg')];
    expect(sortIntoSongs(files).songs).toHaveLength(2);
  });
  it('names a song from a WhatsApp chat’s export without the number it puts first', () => {
    expect(titles([f('WhatsApp Chat - Choir/00000007-Gloria in Excelsis.pdf')])).toEqual([['Gloria in Excelsis', 'pdf', ['00000007-Gloria in Excelsis.pdf']]]);
  });
  it('pairs a MusicXML file with the PDF of the same name', () => {
    const files = [f('Scores/Ave Verum.pdf'), f('Scores/Ave Verum.mxl'), f('Scores/Panis.pdf')];
    expect(titles(files)).toEqual([
      ['Ave Verum', 'musicxml', ['Ave Verum.mxl', 'Ave Verum.pdf']],
      ['Panis', 'pdf', ['Panis.pdf']],
    ]);
  });
  it('leaves out what isn’t a sheet, copies, stickers and files too big or small', () => {
    const files = [
      f('WhatsApp Chat with Choir.txt'),
      f('00000005-AUDIO-2026-11-30.opus'),
      f('STK-20261130-WA0001.webp'),
      f('Gloria.pdf'),
      f('copy/Gloria.pdf'),
      f('tiny.jpg', 3000),
      f('huge.pdf', 30 * 1024 * 1024),
      f('__MACOSX/._Gloria.pdf'),
      f('.DS_Store'),
    ];
    const out = sortIntoSongs(files);
    expect(out.songs.map((s) => s.title)).toEqual(['Gloria']);
    expect(out.left.map((l) => [l.name, l.why])).toEqual([
      // Folder by folder: the copy in its folder after the files beside it.
      ['00000005-AUDIO-2026-11-30.opus', 'not a sheet (a chat’s text, a voice note, a video…)'],
      ['huge.pdf', 'over 20 MB'],
      ['STK-20261130-WA0001.webp', 'a sticker'],
      ['tiny.jpg', 'too small to be a sheet'],
      ['WhatsApp Chat with Choir.txt', 'not a sheet (a chat’s text, a voice note, a video…)'],
      ['Gloria.pdf', 'a copy of another file'],
    ]);
  });
  it('knows a file by its name, else its type', () => {
    expect(kindOf({ name: 'x.MXL', type: '' })).toBe('musicxml');
    expect(kindOf({ name: 'shared', type: 'application/pdf' })).toBe('pdf');
    expect(kindOf({ name: 'Drive.zip', type: '' })).toBe('zip');
    expect(kindOf({ name: 'photo', type: 'image/jpeg' })).toBe('photo');
    expect(kindOf({ name: 'notes.docx', type: '' })).toBeNull();
    expect(madeUpName('PXL_20261130_101010')).toBe(true);
    expect(madeUpName('Ekeresimesi Erutego')).toBe(false);
  });
});
