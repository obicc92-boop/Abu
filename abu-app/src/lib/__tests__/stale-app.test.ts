import { describe, expect, it } from '@jest/globals';

import { isMissingAppFile } from '../stale-app';

describe('a page file gone in an update', () => {
  it('is told from other errors', () => {
    expect(isMissingAppFile(new Error('Chunk /_expo/static/js/web/admin-3d8f.js did not finish registering its modules.'))).toBe(true);
    expect(isMissingAppFile(new SyntaxError("Unexpected token '<'"))).toBe(true);
    expect(isMissingAppFile(new TypeError('Failed to fetch dynamically imported module: https://solfascores.com/x.js'))).toBe(true);
    expect(isMissingAppFile(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isMissingAppFile(null)).toBe(false);
  });
});
