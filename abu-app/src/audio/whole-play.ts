/**
 * How a play of the whole song goes (src/audio/engine.ts `Performance`), from the song and the accompaniment's
 * options (src/audio/acc-setting.ts): its introduction (its last or first bars, the accompaniment alone), every verse,
 * and an interlude (its last bars) between them.
 *
 * No introduction is added before a song whose score has one of its own (the Hallelujah's strings), nor before one
 * whose accompaniment is written in its score: that plays as written, beginning as the score does (the owner,
 * 5 December 2026, of Worthy Is the Lamb, whose orchestra sounds one chord and the choir comes in: "It just starts
 * with one sound… That is how it's written… So SolfaScores app doesn't need to generate accompaniment for those
 * scores"). A hymn whose organ plays its own parts, or one with none written, can still be given one, as organists do.
 */
import { songBars } from '@/score/bars';
import type { ParsedSong } from '@/solfa';

import type { AccPrefs } from './acc-setting';
import type { Performance } from './engine';

/**
 * How many verses the song has: the first and those in its [Verses] block, or as many as are printed under its notes
 * (words rows numbered "1)", "2)", "3)"), whichever is more.
 */
export function songVerses(song: Pick<ParsedSong, 'extraVerses' | 'verseCount'>): number {
  return Math.max(1 + song.extraVerses.length, song.verseCount ?? 1);
}

export function wholePlay(
  song: ParsedSong,
  prefs: Pick<AccPrefs, 'intro' | 'introBars' | 'interlude' | 'allVerses'>,
  /** The score opens with its own introduction, or its accompaniment is written in it: none is added. */
  playsAsWritten: boolean,
): Performance {
  const bars = songBars(song);
  const last = (n: number) => (bars.length > n ? { from: bars[bars.length - n].from, to: bars[bars.length - 1].to } : { from: 0, to: song.total });
  const first = (n: number) => ({ from: 0, to: bars[Math.min(n, bars.length) - 1]?.to ?? song.total });
  return {
    intro: playsAsWritten ? null : prefs.intro === 'last' ? last(prefs.introBars) : prefs.intro === 'first' ? first(prefs.introBars) : null,
    interlude: prefs.interlude > 0 ? last(prefs.interlude) : null,
    verses: prefs.allVerses ? songVerses(song) : 1,
  };
}
