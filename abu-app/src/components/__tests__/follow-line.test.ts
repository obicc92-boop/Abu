import { describe, expect, it } from '@jest/globals';

import { followTo } from '../follow-line';

describe('keeping the line being played in sight', () => {
  it('leaves a line that is in sight where it is', () => {
    expect(followTo(69, 150, 577, 481)).toBeNull();
    expect(followTo(400, 150, 577, 0)).toBeNull();
  });

  it('scrolls down to a line running off the foot, putting it near the top', () => {
    expect(followTo(539, 150, 577, 990)).toBe(1469);
  });

  it('scrolls up to a line above the view (a repeat, or after scrolling down to the mixer)', () => {
    expect(followTo(-900, 150, 577, 2000)).toBe(1040);
    expect(followTo(-300, 150, 577, 200)).toBe(0);
  });

  it('needs only the top of a line taller than the view in sight', () => {
    expect(followTo(30, 900, 577, 100)).toBeNull();
    expect(followTo(200, 900, 577, 100)).toBe(240);
  });

  it('does nothing before the view or the line has been laid out', () => {
    expect(followTo(900, 150, 0, 0)).toBeNull();
    expect(followTo(900, 0, 577, 0)).toBeNull();
  });
});
