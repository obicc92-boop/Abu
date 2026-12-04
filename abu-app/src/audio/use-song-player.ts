import { useEffect, useMemo, useRef, useState } from 'react';

import type { Sung } from '@/api/client';
import { songBars } from '@/score/bars';
import { makeAccompaniment, ownIntroduction, suggestedStyle, writtenInScore, type AccInstrument, type Accompaniment, type AccStyle, type ParsedSong } from '@/solfa';

import { setAccPrefs, useAccPrefs, type AccPrefs } from './acc-setting';

import { getAudioContext, NO_AUDIO_MESSAGE } from './context';
import { defaultTempo, MAX_TEMPO, MAX_TRANSPOSE, MIN_TEMPO, SongPlayer, type MixSettings, type PlayPlace, type Performance, type SungWordsLike } from './engine';
import { sounds } from './instruments';
import { loadSungWords, useWordsWanted, wantWords } from './sung-words';
import { useChosenSound } from './sound-setting';

const TEMPO_STEP = 4;

/**
 * A stretch being played (owner's request, 21 November 2026: "maybe they want to play only one bar, or they want to
 * start in a certain bar"): beats `from` up to `to` (not played), once or round again and again.
 */
export interface PlayRange {
  from: number;
  to: number;
  loop: boolean;
}

/** The player making sound now, anywhere in the app: only one plays at a time. */
let sounding: { stop(): void } | null = null;

/**
 * Player state and actions for a screen. `song` must keep its identity between
 * renders (parse it in useMemo), or the player reloads and stops.
 *
 * @param songKey doh from the song record, used when the sol-fa has no key line
 * @param myPart the listener's part, when known: it starts as "Mine" with focus on
 * @param songId for a player that plays one song after another (the app's own, `NowPlaying`): a new song starts
 *   afresh, with its own tempo, key, mix and count of plays. A preview (the editor's) leaves it out, so typing
 *   keeps the tempo and mix.
 */
/**
 * `plain`: a line played to check it (Check line by line): no introduction, interludes or verses, and no
 * accompaniment SolfaScores makes; only a written one given (`acc`) plays with it. `sung`: the song sung with its
 * words (src/audio/sung-words.ts), when it has a recording: the voices sing from it, if the words are wanted.
 */
export function useSongPlayer(
  song: ParsedSong | null,
  songKey: number,
  myPart: string | null = null,
  songId?: string,
  acc: Accompaniment | null = null,
  { plain = false, sung = null, tags = null }: { plain?: boolean; sung?: Sung | null; tags?: readonly string[] | null } = {},
) {
  const [beat, setBeat] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [timesPlayed, setTimesPlayed] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  // Paused (not stopped): the beat it was on, to carry on from. And whether it has been played at all.
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [played, setPlayed] = useState(false);
  // The stretch playing (or paused in), if not the whole song.
  const [range, setRange] = useState<PlayRange | null>(null);
  // Whether the play paused counts as practice when it carries on to the end (only the whole song, from its start).
  const [pausedCounts, setPausedCounts] = useState(true);
  // Where in the song's order of play a pause left it (after a D.S., say), to carry on there, not take a jump again.
  const [pausedPlace, setPausedPlace] = useState<PlayPlace | null>(null);
  // How far the play has got, 0 to 1 (it never goes back at a repeat or a jump).
  const [done, setDone] = useState(0);
  // Where a play of the whole song is: its introduction, an interlude, or a verse (and which).
  const [section, setSection] = useState<{ kind: 'intro' | 'interlude' | 'verse'; verse: number; verses: number; from: number; to: number } | null>(null);
  const [player] = useState(() => {
    const p: SongPlayer = new SongPlayer(getAudioContext, {
      onBeat: (b) => {
        setBeat(b);
        if (b >= 0) setDone(p.done());
      },
      onFinish: () => setTimesPlayed((n) => n + 1),
      onSection: setSection,
      onStop: () => setPlaying(false),
      // Played to its end (a bar played once, say): the next play is the whole song again.
      onEnd: () => {
        setRange(null);
        setDone(0);
      },
    });
    return p;
  });
  const [tempo, setTempo] = useState(() => (song ? defaultTempo(song) : 84));
  const [transpose, setTranspose] = useState(0);
  const [loop, setLoop] = useState(false);
  const [mix, setMix] = useState<MixSettings>(() => {
    const parts = song?.parts ?? [];
    const mine = myPart && parts.includes(myPart) ? myPart : (parts[0] ?? null);
    return { muted: {}, solo: null, mine, focus: !!myPart && parts.length > 1 };
  });
  // The accompaniment's style picked for this song (below): for the song's own accompaniment, or the song itself.
  const [styleChoice, setStyleChoice] = useState<{ for: object | null; style: AccStyle } | null>(null);

  // The listener's part often arrives after the screen opens (signing in loads it): it becomes "Mine",
  // with focus, unless they've already picked one.
  // The song (by id) whose part the listener picked themselves; null: not picked yet.
  const pickedMine = useRef<string | undefined | null>(null);
  useEffect(() => {
    if (pickedMine.current === songId || !myPart || !song?.parts.includes(myPart)) return;
    const several = song.parts.length > 1;
    setMix((m) => (m.mine === myPart ? m : { ...m, mine: myPart, focus: m.focus || several }));
  }, [myPart, song, songId]);

  useEffect(() => {
    if (!song) return;
    player.load(song, songKey);
    return () => player.stop();
  }, [player, song, songKey]);

  // Another song in the same player: start it afresh. (Set while rendering, so its first frame is already right.)
  const [shownId, setShownId] = useState(songId);
  if (songId !== shownId) {
    setShownId(songId);
    setBeat(-1);
    setDone(0);
    setPausedPlace(null);
    setPausedAt(null);
    setRange(null);
    setPlayed(false);
    setTimesPlayed(0);
    setMessage(null);
    setTempo(song ? defaultTempo(song) : 84);
    setTranspose(0);
    setLoop(false);
    setStyleChoice(null);
    const parts = song?.parts ?? [];
    const mine = myPart && parts.includes(myPart) ? myPart : (parts[0] ?? null);
    setMix({ muted: {}, solo: null, mine, focus: !!myPart && parts.length > 1 });
  }
  useEffect(() => player.setTempo(tempo), [player, tempo]);
  useEffect(() => player.setTranspose(transpose), [player, transpose]);
  useEffect(() => player.setLoop(loop), [player, loop]);
  useEffect(() => player.setMix(mix), [player, mix]);
  // The sound chosen in Me (the choir unless another is chosen), from the next note.
  const sound = useChosenSound();
  useEffect(() => player.setInstrument(sound), [player, sound]);
  // Made ready as soon as there's a song to play, so the first play starts at once on it: downloaded the first time
  // (the choir, about 220 KB) and decoded, and for the sol-fa voice the song's names cut out of their files. The
  // phone's audio is only made here (started by Play, from the tap).
  useEffect(() => {
    if (!song?.total || sound === 'synth') return;
    const ctx = getAudioContext();
    if (ctx) void sounds.load(ctx, sound).then(() => player.getReady(ctx));
  }, [song, sound, player]);

  // Sung with its words: its recording downloaded and decoded (once a job), then the voices sing from it while the
  // tempo is the one it was sung at and the key isn't moved (src/audio/sung-words.ts).
  const wordsWanted = useWordsWanted();
  const [loadedWords, setLoadedWords] = useState<{ job: string; words: SungWordsLike } | null>(null);
  const [wordsFailed, setWordsFailed] = useState<string | null>(null);
  const job = !plain && wordsWanted ? (sung?.job ?? null) : null;
  useEffect(() => {
    if (!job || !sung) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    let live = true;
    loadSungWords(ctx, sung).then(
      (words) => live && setLoadedWords({ job, words }),
      () => live && setWordsFailed(job),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job]);
  const words = job && loadedWords?.job === job ? loadedWords.words : null;
  useEffect(() => player.setSungWords(words), [player, words]);

  // Its accompaniment (src/solfa/accompaniment.ts), which may arrive after the song: joins in without stopping it.
  // A song with none written has one SolfaScores makes from its parts (src/solfa/made-accompaniment.ts), off unless
  // turned on. On, how loud and the rest are kept on the phone; the instrument starts as the score's (or the
  // style's), song by song. The made one's style starts as the song is usually played (`suggestedStyle`: Praise for
  // a spiritual, Gentle for a folk song, else Hymn, the organ). A hymn whose organ plays its own parts starts with
  // that, and can play Gentle or Praise in its place (the owner, 4 December 2026: "The song's own… Gentle or Praise,
  // with the song's own still played first"); one written in the score plays only that (the owner, the same day: "a
  // written accompaniment… should only play the written accompaniment"). A style picked lasts while the song is open.
  const accPrefs = useAccPrefs();
  const tagsKey = (tags ?? []).join('\n');
  const time = song?.meta.time;
  const suggested = useMemo(() => suggestedStyle(tagsKey ? tagsKey.split('\n') : [], time), [tagsKey, time]);
  const onlyWritten = writtenInScore(acc);
  const picked = !plain && !onlyWritten && styleChoice && styleChoice.for === (acc ?? song) ? styleChoice.style : null;
  const madeStyle = acc ? picked : (picked ?? suggested);
  const made = useMemo(() => (song?.total && song.parts.length && madeStyle && !plain ? makeAccompaniment(song, madeStyle) : null), [song, madeStyle, plain]);
  const accPlayed = acc && picked && made ? made : (acc ?? made);
  useEffect(() => player.setAccompanimentNotes(accPlayed), [player, accPlayed]);
  const accOn = acc ? accPrefs.on : accPrefs.madeOn;
  const [accChoice, setAccChoice] = useState<{ for: Accompaniment | null; instrument: AccInstrument } | null>(null);
  const accInstrument = accChoice && accChoice.for === accPlayed ? accChoice.instrument : (accPlayed?.instrument ?? 'piano');
  // Its layers (the Hallelujah's trumpets and timpani), each on unless turned off, song by song.
  const [layersChoice, setLayersChoice] = useState<{ for: Accompaniment | null; off: string[] } | null>(null);
  const layersOff = useMemo(() => (layersChoice && layersChoice.for === accPlayed ? layersChoice.off : []), [layersChoice, accPlayed]);
  useEffect(
    () => player.setAccompaniment({ on: accOn, instrument: accInstrument, level: accPrefs.level, layersOff }),
    [player, accOn, accPrefs.level, accInstrument, layersOff],
  );
  // The introduction written in the score, when the song opens with one (the Hallelujah's strings), with the layers
  // playing: it's the introduction, so none is added before it.
  const ownIntro = useMemo(() => {
    if (!song?.total || !acc || accPlayed !== acc) return null;
    return ownIntroduction(song, acc, (acc.layers ?? []).filter((l) => !layersOff.includes(l.label)));
  }, [song, acc, accPlayed, layersOff]);
  // A play of the whole song: its introduction (its last or first bars, the accompaniment alone, unless it has its
  // own), and every verse, with an interlude (its last bars) between, as the options say.
  const performance = useMemo((): Performance => {
    if (!song?.total || plain) return { intro: null, interlude: null, verses: 1 };
    const bars = songBars(song);
    const last = (n: number) => (bars.length > n ? { from: bars[bars.length - n].from, to: bars[bars.length - 1].to } : { from: 0, to: song.total });
    const first = (n: number) => ({ from: 0, to: bars[Math.min(n, bars.length) - 1]?.to ?? song.total });
    return {
      intro: ownIntro ? null : accPrefs.intro === 'last' ? last(accPrefs.introBars) : accPrefs.intro === 'first' ? first(accPrefs.introBars) : null,
      interlude: accPrefs.interlude > 0 ? last(accPrefs.interlude) : null,
      verses: accPrefs.allVerses ? 1 + song.extraVerses.length : 1,
    };
  }, [song, plain, ownIntro, accPrefs.intro, accPrefs.introBars, accPrefs.interlude, accPrefs.allVerses]);
  useEffect(() => player.setPerformance(performance), [player, performance]);

  /**
   * Starts the player at `from`, to the end or round `stretch`; `counts`: reaching the end is practice. Straight
   * from the tap, so browsers allow the sound.
   */
  const start = (from: number, stretch: PlayRange | null, counts: boolean, resume: PlayPlace | null = null) => {
    if (!song?.total) {
      setMessage('This song has no sol-fa to play yet.');
      return;
    }
    setMessage(null);
    setPlaying(true);
    if (sounding && sounding !== player) sounding.stop();
    sounding = player;
    setPlayed(true);
    setPausedAt(null);
    setPausedPlace(null);
    setRange(stretch);
    // The song follows its repeats and jumps (carrying on in its order of play after a pause); a bar, played once
    // or looped, plays as written.
    const opts = !stretch ? { counts, ...(resume ? { resume } : {}) } : stretch.loop ? { loop: { from: stretch.from, to: stretch.to } } : { until: stretch.to };
    void player.play(from, opts).then((ok) => {
      if (!ok) {
        setPlaying(false);
        setRange(null);
        setMessage(NO_AUDIO_MESSAGE);
      }
    });
  };

  /**
   * Stop where it is, to carry on from there with `togglePlay` (in the stretch, if one is playing, or where it was
   * in the song's order of play: past a D.S., it carries on from the segno's pass; in verse 2, in verse 2).
   */
  const pause = () => {
    if (!playing) return;
    // The written beat sounding now, and where it is in the order of play.
    const place = player.place();
    const seg = place ? place.order[place.index] : null;
    const at = place && seg ? Math.max(seg.from, Math.floor(place.beat)) : -1;
    setPausedCounts(player.counting);
    setDone(player.done());
    player.stop();
    if (place && at >= 0) {
      setPausedPlace({ ...place, beat: at });
      setBeat(at);
      setPausedAt(at);
    }
  };

  /**
   * Play (carrying on from a pause, in the stretch if one was playing), or pause: every play button pauses (the
   * owner, 4 December 2026: "there is no way someone can pause a playing song… it has to start every time from the
   * beginning"; it stopped, and forgot where it was). Stop goes back to the start. Call it straight from the tap.
   */
  const togglePlay = () => {
    if (playing) {
      pause();
      return;
    }
    // From the start, the whole song counts as practice; carrying on keeps what the play was.
    if (pausedAt === null) start(0, null, true);
    else start(pausedAt, range, pausedCounts, pausedPlace);
  };

  return {
    /** The song's accompaniment (written, or one SolfaScores makes) and how it plays; null for a song with no notes. */
    accompaniment: accPlayed
      ? {
          ...accPrefs,
          source: accPlayed.source,
          label: accPlayed.label,
          /** The made one's style: the one picked for this song, else the one it starts with. */
          style: madeStyle ?? suggested,
          /** A hymn's own organ, played or not (a made one can play in its place); null when written in the score. */
          own: acc && !plain && !onlyWritten ? { label: acc.label, instrument: acc.instrument } : null,
          on: accOn,
          instrument: accInstrument,
          verses: 1 + (song?.extraVerses.length ?? 0),
          /** The bars of the introduction written in the score, when the song opens with one (none is added); else 0. */
          ownIntroBars: ownIntro && song ? songBars(song).filter((b) => b.to <= ownIntro.to + 1e-6).length : 0,
          /** Its layers, each on or off. */
          layers: (accPlayed.layers ?? []).map((l) => ({ label: l.label, on: !layersOff.includes(l.label) })),
        }
      : null,
    /** Where a play of the whole song is: its introduction, an interlude, or a verse; null when stopped. */
    section,
    /**
     * The song sung with its words, when it has a recording: whether they're wanted (kept on the phone), ready
     * (downloaded), heard now (at the tempo they were sung at, in their key), and a way back to that tempo and key.
     */
    words:
      sung && !plain
        ? {
            wanted: wordsWanted,
            ready: !!words,
            failed: wordsFailed === sung.job,
            heard: !!words && transpose === 0 && tempo === sung.tempo,
            tempo: sung.tempo,
            setWanted: wantWords,
            backToTheirs: () => {
              setTempo(sung.tempo);
              setTranspose(0);
            },
          }
        : null,
    setAccOn: (on: boolean) => setAccPrefs(acc ? { on } : { madeOn: on }),
    setAccLevel: (level: number) => setAccPrefs({ level }),
    setAccInstrument: (instrument: AccInstrument) => setAccChoice({ for: accPlayed, instrument }),
    /** A layer (Trumpets) on or off, for this song. */
    setAccLayer: (label: string, on: boolean) => setLayersChoice({ for: accPlayed, off: on ? layersOff.filter((l) => l !== label) : [...new Set([...layersOff, label])] }),
    /**
     * The made accompaniment's style, while this song is open (another song starts as it's usually played); its
     * instrument follows. For a hymn's organ, `own` plays that one again, and a style plays in its place; an
     * accompaniment written in the score has no style (it plays as written).
     */
    setAccStyle: (style: AccStyle | 'own') => {
      setStyleChoice(style === 'own' ? null : { for: acc ?? song, style });
      setAccChoice(null);
    },
    setAccOptions: (change: Partial<Pick<AccPrefs, 'intro' | 'introBars' | 'interlude' | 'allVerses' | 'chords'>>) => setAccPrefs(change),
    beat,
    playing,
    timesPlayed,
    message,
    tempo,
    transpose,
    loop,
    mix,
    pausedAt,
    played,
    /** The stretch playing, or paused in ("Playing bar 5", "Looping bars 5–6"); null for the whole song. */
    range,
    /** How far the play has got, 0 to 1: through the song in its order of play (never back at a repeat), or a bar in the song. */
    done,
    togglePlay,
    /** Play from a beat (a bar's first) to the end. Call it straight from the tap. Only from 0 is it practice. */
    playFrom: (beat: number) => start(Math.max(0, beat), null, beat <= 0),
    /**
     * Play beats `from` up to `to` (a bar, or several), once or, with `loop`, round again and again until stopped.
     * Call it straight from the tap. Not counted as practice.
     */
    playRange: (from: number, to: number, opts: { loop?: boolean } = {}) =>
      start(Math.max(0, from), { from: Math.max(0, from), to, loop: !!opts.loop }, false),
    /** Stop where it is, to carry on from there with `togglePlay`. */
    pause,
    stop: () => {
      player.stop();
      setPausedAt(null);
      setPausedPlace(null);
      setRange(null);
      setDone(0);
    },
    changeTempo: (delta: number) => setTempo((t) => Math.max(MIN_TEMPO, Math.min(MAX_TEMPO, t + delta * TEMPO_STEP))),
    changeKey: (delta: number) => setTranspose((t) => Math.max(-MAX_TRANSPOSE, Math.min(MAX_TRANSPOSE, t + delta))),
    toggleLoop: () => setLoop((l) => !l),
    toggleFocus: () => setMix((m) => ({ ...m, focus: !m.focus })),
    /** Tapping a part: clears a solo if there is one, else mutes or unmutes. */
    toggleMute: (part: string) =>
      setMix((m) => (m.solo ? { ...m, solo: null } : { ...m, muted: { ...m.muted, [part]: !m.muted[part] } })),
    toggleSolo: (part: string) => setMix((m) => ({ ...m, solo: m.solo === part ? null : part })),
    setMine: (part: string) => {
      pickedMine.current = songId;
      setMix((m) => ({ ...m, mine: part }));
    },
  };
}
