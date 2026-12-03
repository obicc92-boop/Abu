/**
 * Songs sung with their words, on the song's page (the owner, 3 December 2026: "So we do the sulfur part… and then the
 * ones they sing the words. So you can now integrate it into the app"; abu-api/src/domain/singing.ts). Each part's
 * recording (sung on the owner's Mac by an AI singing model, approved by an admin) is downloaded and decoded when the
 * song's page opens, and handed to the player (engine.ts `setSungWords`), which sings each note from it while the song
 * plays at the tempo it was sung at, in its key, in the first verse. An admin hears a recording waiting for their check
 * the same way. Whether to sing the words at all is kept on the phone: on, unless turned off.
 */
import { useSyncExternalStore } from 'react';

import { singingUrl, type Sung } from '@/api/client';
import { readSetting, writeSetting } from '@/lib/storage';

import type { SungWordsLike } from './engine';
import { sounds } from './instruments';
import type { AudioBufferLike, AudioContextLike } from './types';

const WORDS_KEY = 'abu.words';
let on: boolean | null = null;
const listeners = new Set<() => void>();

/** Whether songs with their words sung are sung with them (on, unless turned off). */
export function wordsWanted(): boolean {
  if (on === null) on = readSetting(WORDS_KEY) !== 'off';
  return on;
}

export function wantWords(yes: boolean): void {
  on = yes;
  writeSetting(WORDS_KEY, yes ? null : 'off');
  for (const l of listeners) l();
}

export function useWordsWanted(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    wordsWanted,
    wordsWanted,
  );
}

/** The recordings decoded, by job, so a page opened again (or another player of the song) doesn't fetch them again. */
const decoded = new Map<string, Promise<SungWordsLike>>();
/** The files encoded as the recordings are (AAC, 24 kHz): the decoder's silence before them is measured with its click. */
const CLICK = 'click-aac-24000.m4a';

/** A recording's parts, downloaded and decoded (once per job), ready for the player. */
export function loadSungWords(ctx: AudioContextLike, sung: Sung): Promise<SungWordsLike> {
  let p = decoded.get(sung.job);
  if (!p) {
    p = (async () => {
      if (!ctx.decodeAudioData) throw new Error('No recordings on this phone.');
      const [delay, ...buffers] = await Promise.all([
        sounds.decoderDelay(ctx, CLICK),
        ...sung.parts.map(async (part): Promise<AudioBufferLike> => {
          const res = await fetch(singingUrl(part.key));
          if (!res.ok) throw new Error(`The ${part.part} part didn’t download.`);
          return ctx.decodeAudioData!(await res.arrayBuffer());
        }),
      ]);
      return { tempo: sung.tempo, leadIn: sung.lead_in, delay, parts: Object.fromEntries(sung.parts.map((part, i) => [part.part, buffers[i]])) };
    })();
    p.catch(() => decoded.delete(sung.job));
    decoded.set(sung.job, p);
  }
  return p;
}
