/**
 * Whether songs play with their accompaniment, and how loud, kept on the phone for every song (the accompaniment
 * options: src/components/accompaniment-sheet.tsx). The instrument is chosen song by song, starting from the score's.
 */
import { useSyncExternalStore } from 'react';

import { readSetting, writeSetting } from '@/lib/storage';

const KEY = 'abu.accompaniment';

export interface AccPrefs {
  on: boolean;
  /** 0 (silent) to 1.5; 1 is a little under one part. */
  level: number;
}

const DEFAULT: AccPrefs = { on: true, level: 1 };
let current: AccPrefs | null = null;
const listeners = new Set<() => void>();

export function accPrefs(): AccPrefs {
  if (!current) {
    try {
      const saved = JSON.parse(readSetting(KEY) ?? 'null') as Partial<AccPrefs> | null;
      current = { on: saved?.on ?? DEFAULT.on, level: typeof saved?.level === 'number' ? Math.max(0, Math.min(1.5, saved.level)) : DEFAULT.level };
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
