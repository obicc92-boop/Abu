import { describe, expect, it } from '@jest/globals';

import { mentionsIn } from '../mentions';

const people = [
  { id: 'ada', name: 'Ada' },
  { id: 'ada-obi', name: 'Ada Obi' },
  { id: 'adaeze', name: 'Adaeze' },
  { id: 'emeka', name: 'Emeka (Bass)' },
];

describe('mentionsIn', () => {
  it('finds each whole name, the longest first', () => {
    expect(mentionsIn('Please lead the Gloria, @Ada Obi', people)).toEqual(['ada-obi']);
    expect(mentionsIn('@Ada and @Ada Obi', people).sort()).toEqual(['ada', 'ada-obi']);
    expect(mentionsIn('@Adaeze, thanks', people)).toEqual(['adaeze']);
    expect(mentionsIn('@Adanna is new', people)).toEqual([]);
    expect(mentionsIn('Ask @Emeka (Bass).', people)).toEqual(['emeka']);
    expect(mentionsIn('No one here', people)).toEqual([]);
  });
});
