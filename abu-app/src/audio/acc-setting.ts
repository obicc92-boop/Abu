/**
 * Whether songs play with their accompaniment, and how loud, kept on the phone for every song (the accompaniment
 * options: src/components/accompaniment-sheet.tsx). The instrument is chosen song by song, starting from the score's.
 */
import { useSyncExternalStore } from 'react';

import { readSetting, writeSetting } from '@/lib/storage';
import type { AccStyle } from '@/solfa';

const KEY = 'abu.accompaniment';

export interface AccPrefs {
  /** A written accompaniment plays (on unless turned off). */
  on: boolean;
  /** One SolfaScores makes plays, for songs with none written (off unless turned on). */
  madeOn: boolean;
  /** 0 (silent) to 1.5; 1 is a little under one part. */
  level: number;
  /** How the one SolfaScores makes plays. */
  style: AccStyle;
  /** An introduction before the song: none, its last line, or its first; and how many bars. */
  intro: 'none' | 'last' | 'first';
  introBars: number;
  /** Bars of interlude between verses (0: none), when every verse is sung. */
  interlude: number;
  /** Sing every verse: the song again for each of its verses after the first. */
  allVerses: boolean;
  /** The chords' names over the sol-fa. */
  chords: boolean;
}

const DEFAULT: AccPrefs = { on: true, madeOn: false, level: 1, style: 'hymn', intro: 'none', introBars: 4, interlude: 2, allVerses: false, chords: false };
let current: AccPrefs | null = null;
const listeners = new Set<() => void>();

export function accPrefs(): AccPrefs {
  if (!current) {
    try {
      const saved = JSON.parse(readSetting(KEY) ?? 'null') as Partial<AccPrefs> | null;
      current = { ...DEFAULT, ...(saved ?? {}) };
      current.level = Math.max(0, Math.min(1.5, Number(current.level) || DEFAULT.level));
    } catch {
      current = DEFAULT;
    }
  }
  return current;
}

export function setAccPrefs(change: Partial<AccPrefs>): void {
  current = { ...accPrefs(), ...change };
  writeSetting(KEY, JSON.stringify(current));
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useAccPrefs(): AccPrefs {
  return useSyncExternalStore(subscribe, accPrefs, accPrefs);
}
