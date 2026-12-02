import { describe, expect, it } from '@jest/globals';

import { setPastedSolfa, takePastedDraft } from '../paste-draft';

describe('the pasted song handed to the song editor', () => {
  const text = 'title: Gloria\nkey: G\ntime: 4/4\nS  d :r :m :f |';
  const sheet = { name: 'Gloria.pdf', type: 'application/pdf', uri: 'blob:x' };
  it('is the same when asked twice as the editor opens, and gone a while later', () => {
    setPastedSolfa(text, null, { importId: 'many-1', sheet });
    const first = takePastedDraft(1000);
    expect(first).toMatchObject({ title: 'Gloria', solfa: text, sheet, importId: 'many-1' });
    // The editor's first render thrown away and run again: the same song, not nothing.
    expect(takePastedDraft(1400)).toBe(first);
    expect(takePastedDraft(7000)).toBeNull();
  });
  it('is the newest pasted', () => {
    setPastedSolfa(text);
    takePastedDraft(1000);
    setPastedSolfa(text.replace('Gloria', 'Sanctus'));
    expect(takePastedDraft(1200)).toMatchObject({ title: 'Sanctus', sheet: null });
  });
});
