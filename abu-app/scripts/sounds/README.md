# The player's instrument sounds

`public/sounds/` holds the recordings the player uses when someone picks Piano, Strings, Choir or Choir 2 under Me → Settings → Sound (the synth needs none). Choir 2 is the first choir, kept as a choice for anyone who prefers it (owner's decision, 21 November 2026). They download only when chosen, once, and the service worker keeps them on the phone. These scripts rebuild them.

## Sources

Put them in one folder (`<sources>` below), laid out as shown.

| Sound | Source | Licence | In `<sources>` |
|---|---|---|---|
| Piano | Salamander Grand Piano V3 by Alexander Holm (https://archive.org/details/SalamanderGrandPianoV3), as the MP3s Tone.js hosts at https://tonejs.github.io/audio/salamander/: `Ds2 Fs2 A2 C3 Ds3 Fs3 A3 C4 Ds4 Fs4 A4 C5 Ds5 Fs5 A5 C6` `.mp3` | CC BY 3.0: credit needed (Me's footer and `public/sounds/LICENSES.txt`) | `salamander_tonejs/Ds2.mp3` … |
| Strings | VSCO 2 Community Edition, https://github.com/sgossner/VSCO-2-CE (tree `440300901dfe9275fd84e0b7763af1f8443ae62e`), the section sustains with vibrato. VSCO names notes an octave low; rename each to the pitch it sounds and its section (table below) | CC0: no credit needed. The app shows no company names, so the studio isn't named in it | `src_strings/E2_cello.wav` … |
| Choir | epic-choir v1.0 by thepok, https://github.com/thepok/epic-choir (tag `v1.0`, commit `38df98f5dbb1`), the release zips `epic-choir-v1.0-A.zip`, `-S.zip`, `-B.zip` and `-T.zip` (about 170 MB each; only the 12 files below are used). Made from VocalSet 1.2 (Wilkins, Seetharaman, Wahl, Pardo 2018), https://doi.org/10.5281/zenodo.1442513 | CC BY 4.0, VocalSet's and epic-choir's: credit needed, with a note of what was changed (`public/sounds/LICENSES.txt`, Me's footer) | `epic_choir/samples/A/A_ah_mf_As3.wav` … (the zips unpacked into one folder: they share the `samples/` tree) |
| Trumpet and timpani (an accompaniment's layers only) | VSCO 2 Community Edition, as the strings: `Brass/Trumpet/sus/Sum_SHTrumpet_sus_<A2 C3 D#3 G3 A#3 D4 F4 A4 C5>_v3_rr1.wav` and `Percussion/Timpani/Timpani<1-5>_Hit_v3_rr1_Sum.wav`, each note at the pitch the SFZ branch's `TrumpetSus.sfz` and `Timpani.sfz` give it (`pitch_keycenter`: the trumpet's names are an octave low; the drums are F♯2, B♭2, C♯3, E3 and F♯3) | CC0 | `vsco_trumpet/…`, `vsco_timpani/…` (the file names as they are) |
| Choir 2 | Preset 52, "Choir Aahs", of FluidR3_GM.sf2 by Frank Wen (for example Debian's or Ubuntu's `fluid-soundfont-gm` package, `/usr/share/sounds/sf2/FluidR3_GM.sf2`), pulled with `sf2pull.mjs` | MIT: the notice must go with the samples (`public/sounds/LICENSES.txt`) and the credit is in Me's footer | `fluid_sf2/52/` |

The strings, from the repository's `Strings/` folder:

| File in `src_strings/` | In VSCO 2 CE |
|---|---|
| `E2_cello.wav`, `G2_cello.wav`, `B2_cello.wav`, `D3_cello.wav`, `F3_cello.wav` | `Cello Section/susvib/susvib_E1_v3_1.wav`, `…_G1_v3_1.wav`, `…_B1_v3_1.wav`, `…_D2_v3_1.wav`, `…_F2_v3_1.wav` |
| `G3_viola.wav`, `B3_viola.wav`, `D4_viola.wav`, `F4_viola.wav`, `A4_viola.wav` | `Viola Section/susvib/ViolaEns_susvib_G2_v2_1.wav`, `…_B2_v2_1.wav`, `…_D3_v2_1.wav`, `…_F3_v2_1.wav`, `…_A3_v2_1.wav` |
| `C5_violin.wav`, `E5_violin.wav`, `G5_violin.wav`, `B5_violin.wav` | `Violin Section/susVib/VlnEns_susVib_C4_v2.wav`, `…_E4_v2.wav`, `…_G4_v2.wav`, `…_B4_v2.wav` |

The choir, from epic-choir's `samples/` (the "ah" vowel at mf; first 16 hex digits of each file's SHA-256):

| Voice | File in the choir | From | SHA-256 |
|---|---|---|---|
| women | `choir/women/Bb3.mp3` | `samples/A/A_ah_mf_As3.wav` | `0001df7bf644db49` |
| women | `choir/women/D4.mp3` | `samples/A/A_ah_mf_D4.wav` | `b4382c7d2601ffc3` |
| women | `choir/women/Gb4.mp3` | `samples/A/A_ah_mf_Fs4.wav` | `dd2a08a8212d06d7` |
| women | `choir/women/Bb4.mp3` | `samples/A/A_ah_mf_As4.wav` | `8a352f86aa9c3043` |
| women | `choir/women/D5.mp3` | `samples/A/A_ah_mf_D5.wav` | `925408d68855fe78` |
| women | `choir/women/Gb5.mp3` | `samples/S/S_ah_mf_Fs5.wav` | `f2211102b4d1a250` |
| men | `choir/men/Bb2.mp3` | `samples/B/B_ah_mf_As2.wav` | `f349ad680c7db8d1` |
| men | `choir/men/D3.mp3` | `samples/B/B_ah_mf_D3.wav` | `23cff10535f27b43` |
| men | `choir/men/Gb3.mp3` | `samples/B/B_ah_mf_Fs3.wav` | `688504cdd1a2a1c7` |
| men | `choir/men/Bb3.mp3` | `samples/B/B_ah_mf_As3.wav` | `febfe1ee6916414c` |
| men | `choir/men/D4.mp3` | `samples/B/B_ah_mf_D4.wav` | `970814572f69f197` |
| men | `choir/men/Gb4.mp3` | `samples/T/T_ah_mf_Fs4.wav` | `3a50de4d4e28ba91` |

The release zips can be read without downloading them whole: GitHub serves them with range requests, so a small reader can list a zip's directory and fetch only these files. Don't commit the zips or the WAVs: only the built MP3s and the manifest go in `public/sounds`.

## Rebuilding

Needs macOS (the scripts decode with `afconvert`) and Node 22 or later.

```sh
cd abu-app/scripts/sounds
npm install --no-package-lock                 # the MP3 encoder, @breezystack/lamejs 1.2.7, in this folder only
node sf2pull.mjs /path/to/FluidR3_GM.sf2 <sources>/fluid_sf2 52   # a file, or a URL that allows range requests
# the choir: the 12 files above, at <sources>/epic_choir/samples/<A|S|B|T>/... (from the v1.0 release zips)
node build.mjs <sources> ../../public/sounds  # the MP3s and manifest.json (about a minute: the choir's notes are tested through the codec)
node calib.mjs ../../public/sounds            # click-44100.mp3 and click-32000.mp3
```

The trumpet and timpani (2 December 2026, for Handel's trumpets and timpani over the Hallelujah Chorus's strings) are built on their own, with macOS's AAC encoder and nothing installed, and added to the manifest beside the others (left as they are):

```sh
node orchestra.mjs <sources> ../../public/sounds  # trumpet/, timpani/, click-aac-44100.m4a, and their entries in manifest.json
```

The **sol-fa names** (2 December 2026, the owner: "a voice that can sing the solfa notation like do, re, mi…"; `src/audio/sung-names.ts`) are sung by an AI singing model, not recorded, and built the same way with nothing installed in the repository:

1. **The model**, SoulX-Singer (Apache 2.0, https://github.com/Soul-AILab/SoulX-Singer, commit `81aeb3a`), installed outside the repository in `Music app/tools/soulx-singer/` (the owner's choice, 2 December 2026, over a paid online GPU): its code in `repo/` (with `from __future__ import annotations` added to `mel_transform.py` and `vocoder.py`, for the Mac's Python 3.9), `models/model.pt` (2.8 GB, from https://huggingface.co/Soul-AILab/SoulX-Singer), and a virtual environment `venv/` with PyTorch 2.2.0 and torchaudio 2.2.0 (the last for Intel Macs), numpy < 2, transformers 4.41.2, omegaconf, tqdm, soundfile, scipy, librosa and accelerate < 1.11. `solfa/render.py` (copied there) runs it on the processor: about 8 minutes for each voice's sixteen names at one note.
2. **The voices it copies**: two singers of VocalSet 1.2 (CC BY 4.0) singing "Row, Row, Row Your Boat" straight: rows 444 (a woman, first 7 s) and 1695 (a man, first 7.5 s) of the Hugging Face mirror `Bill13579/vocalset-mirror` (Zenodo's 6 GB zip can't be read in pieces). `solfa/women_voice.json` and `solfa/men_voice.json` say when each word starts and at what pitch, as the model needs to copy a voice (from their pitch, measured every 20 ms, and the song's words).
3. **The scores**: from `tools/soulx-singer`, `python3 <repo>/abu-app/scripts/sounds/solfa/syllables.py <dir> women 55 59 63 67 71 75` and `… <dir> men 39 43 47 51 55 59 63 67` (the women's G5, 79, is left out by the repair anyway) write each pitch's score to `<dir>/targets/` and the jobs to `<dir>/jobs-women.json` and `jobs-men.json`, sung with `caffeinate -i venv/bin/python render.py <dir>/jobs-women.json` (every path absolute, as render.py works from the model's code folder; each render to `<dir>/<voice>-<midi>.wav`). The same scores, voices and seed (12306, or a job's `"seed"`) sing the same names again. Each pitch's score is every name held 1.3 s with a rest after, eight to a segment, sung as English words: doh `D OW1`, ray `R EY1`, me `M IY1`, fah `F AA1`, soh `S OW1`, lah `L AA1`, te `T IY1`; the raised names in "ee", the lowered in "aw". About eight minutes a pitch, two hours for all fourteen.
4. **The repair** (3 December 2026, the owner: "it is not on perfect pitch and the solfa pronounciation is not smoot yet… some friction in the pronounciation and sharp S sound for soh and t or tah"): `venv/bin/python <repo>/abu-app/scripts/sounds/solfa/clean.py <rendersDir> <cleanDir>`. Measured on the 240 names first sung:
   - For a name's first tenth of a second the voice was 30 to 45 cents off its note (r and le up to 80), mostly sliding up into it, and its held part wandered by about 20 cents either way.
   - The s of soh hissed for about a quarter of a second before the vowel, all of it above 4 kHz; t and the men's f for about a tenth.
   - At the women's G5 the model sang the names an octave low, or with a strong sound an octave below (two notes at once). The first build's check, by the period near the note's, let 11 of them through, so sopranos' high notes were sung an octave down.

   `clean.py` puts each name on its note: the pitch is read every 5 ms (pYIN, from well below the note, so a voice an octave low is seen as one), and the sound is played a little faster or slower as it goes (a varying resample), so only movement quicker than about 40 ms is left. It cuts the s to 0.09 s and the f to 0.07 s (each faded in), keeps only the t's burst and the last 15 ms of its breath (a short, unaspirated t, as te is sung in sol-fa, not the English "tsee"), turns their highs above 5 kHz down by 4 to 10 dB (the s quieter by 5 dB more, the f 3, the t 6), then brings any consonant's highs above 3 kHz down until their loudest 5 ms are 24 dB under its vowel for s and f (`CONS_CAP_DB`) and 30 for the rest, t and d (`PLOSIVE_CAP_DB`, where doh's d is by itself) (the owner, after the first repair: "some consonants of the solfa like t is still sounding very sharp", then "te and de still sounds a bit sharp": the t's were 15 dB under, de's d 16, doh's d 30, the s's 22), and turns the names sung in "ee" (te, de, re, fe, se, le, me) down 5 dB between 2 and 4.5 kHz (`EE_CUT_DB`), where "ee" is up to 10 dB stronger than doh's or soh's and pierces, as a choir sings "ee" darker and rounder, and leaves out a name not found within half an octave of its note, or with a sound an octave below it within 25 dB of the note. Each name's voice then starts exactly where the score's note does. Its voice is also **brought in firmly** (the owner, the same evening: "there is still small pause in between… It seems as if they are breathing in between notes"): each name was sung alone after a rest, so its voice came in from 20 to 38 dB under its held vowel and took about 0.1 s to arrive; its first 0.15 s is now raised to no more than 8 dB under the vowel (`LIFT_DB`, by 18 dB at most), so it reaches 10 dB under within 10 to 15 ms, the consonant before it (s, t, f) left as it is. Only the voice's body (below 3 kHz) is raised, and its highs there are kept no brighter than the held vowel's own: raised whole, the breath at the start of te and de came up too (their highs 5 and 8 dB louder), and sounded sharp. The renders as sung and as cleaned are kept beside the model in `tools/soulx-singer/solfa-names/` (`renders/`, `clean/`), so the build can be run again without singing them again.
5. **The build**: `node solfa.mjs <cleanDir> ../../public/sounds` writes `solfa/<voice>-<note>.m4a` (a voice's names at one note in one file, `at` where each starts: a file each was half container), `click-aac-24000.m4a` and the manifest's `solfa` entries; give `click-aac-24000.m4a` back its committed copy afterwards (`git checkout`), as the encoder stamps it differently each time (same sound, same decoder delay). Each name is cut from its consonant and looped in its held vowel (the first loop seamless through the codec), levelled, and not tuned again (its period here read two low men's names, on their note, 21 and 28 cents off). Each name's `vowel` says where its voice starts after its consonant: the player starts the name that much before its beat (at most 0.12 s, `NAME_LEAD_S` in `src/audio/engine.ts`), so the consonant comes before the beat and the vowel on it, as a singer sings, and, when the next note follows straight on, holds the vowel at full to the next beat and fades it over 0.08 s after it while the next name's voice comes in (`NAME_XFADE_S`); before a rest, or played shorter (staccato), it fades over the last 0.08 s of its note (`NAME_FADE_S`). Notes used to stop at 95% of their length and fade over 0.1 s, so short ones were half fade.

   The gaps at the note changes, measured on the app's recordings in Chrome (how far the sound drops, and how long it stays more than 6 dB down): the test phrase 15.7 dB and 108 ms at first, 13.2 dB and 75 ms with the names on pitch, 7.2 dB and 10 ms with them joined; Abide with Me 13.5 dB and 90 ms, 9.8 and 55, 6.3 and 5. What's left is the consonants (m, r, d), as in a singer's. With the t softened, Abide with Me's sharpest 5 ms above 3 kHz is 11.7 dB under its average level (8.0 before; 5.8 as first built); the gaps stayed as they were. What's brightest now is the held "ee" of me and te, the vowel itself; with "ee" darker and t and d capped at 30 dB under, the test phrase's sharpest moment between 2 and 4.5 kHz is 4.4 dB softer and above 3 kHz 3 dB softer, the gaps and pitch as they were.

   Results, recorded from the app in Chrome: a soprano's test phrase sung within 10 cents of its notes for 91% of its sung time (61% before); in Abide with Me, sung by all four parts, the loudest hiss above 5 kHz 13 dB quieter (−22.8 dB against the average level, was −9.5). The women's names are now from G3 to E♭5 (224 names), and a soprano's notes above it are sung with the E♭5 ones.

**The sopranos' own voice** (4 December 2026, the owner: the soprano "doesn't sound so great and like a human soprano"; then, hearing the new one, "this sounds more natural… the vibrato is a little bit too much"). Measured first: the women's names were frozen on pitch by the repair (0 cents of movement, where real women singers have 5 to 12), had no vibrato (the woman copied sang "straight"), were 4 to 6 dB duller than the model sang them between 2 and 4.5 kHz, and sopranos' notes above E♭5 were the E♭5 names stretched. Now:

1. **The voice**: VocalSet's women all sang "Row, Row, Row" and their arpeggios in the same key, so who's a soprano can't be told from them; of the 9 women's "Row, Row, Row" sung **with vibrato** (the Hugging Face mirror's rows 76, 261, 447, 630, 786, 973, 1155, 1338 and 1516: each singer's excerpts are a spoken row, then three straight, then three with vibrato, Caro, Dona, Row), three with the brightest tone and evenest vibrato were tried, five names at G4, D5 and G5 each, and the first (row 76, its first 6.9 s) sang on pitch, brightest, with the fullest vibrato. `solfa/voice_meta.py <excerpt.wav> <out.wav> <out.json> <index>` cuts a "Row, Row, Row" after "…the stream" and finds its words by lining its pitch up with the tune (within 0.1 s of the women's hand-made one), giving `solfa/soprano_voice.json`; the cut is `voices/soprano_voice.wav` beside the model.
2. **G5**: left to itself ("score" control) the model sings G5 an octave low whoever's voice it copies; to the model's "melody" control, a pitch line drawn with a singer's vibrato (`vibrato_track` in `solfa/meta.py`), it sings it on its note (a little duller). So `syllables.py <dir> soprano 79m 77 75 72 69 66 63 60` (an `m` after a pitch: the drawn line); A5 came out rough and is left to G5's names stretched (one A5 in the live songs then).
3. **The repair** (`clean.py`): for other voices, from now on, the pitch is put right fully only where the voice comes in (`FIX_S`), then only its slow drift (`SLOW_S`), and `VIBRATO_KEEP` of the vibrato is kept. **The soprano's vibrato is made steady** (`STEADY_VIBRATO`): the model sang it about 80 cents either way, an opera singer's, its depth changing 7 to 14 cents from cycle to cycle (most at F5) and its speed 0.5 to 0.8 Hz; 45 cents of it was "a little bit too much", then 30 cents too, on long notes ("when the soprano has to stretch the voice… the vibrato is really kind of unsteady"), so each note is put on its note and given an even vibrato of 20 cents either way at the speed it sang (`vibrato_rate`, 5.2 to 6.5 Hz), growing in from 0.2 s over 0.3 s, as a singer's does; each name's speed is written to `vibrato.json` beside the cleaned names. Every note's average within 4 cents of it. The "ee" darkening halved (`EE_CUT_DB` -2.5).
4. **The build**: `solfa.mjs` (from a folder with the women's and men's cleaned names as before, the soprano's, and its `vibrato.json`), 48 kbps (32 before: at 32 kbps 57 loops ticked through the codec, at 48 kbps 10, none the soprano's), the soprano's loops (from `vibrato.json`) starting once its vibrato is at full depth and two or three whole cycles of it long, so a long note's vibrato carries on evenly: held 8 s, 28 of its names' vibrato wavered 2.5 cents in depth (median; 4.3 the worst tenth), where with 30 cents kept as sung it wavered 15 (30). 352 names, 2.4 MB. The player sang sopranos (S, S1, SoloS) with `soprano` and altos with `women` (`nameVoice` in `src/audio/sung-names.ts`) until the parts had their own (below).

Recorded from the app in Chrome, the soprano alone on Abide with Me and Locus Iste: as loud as before, the share of its movement that's vibrato 20 to 23% (2 to 4% before), 9 to 11 dB more between 2 and 4.5 kHz.

**The altos', tenors' and basses' own voices** (4 December 2026, the owner: "Continue with other parts"), made as the soprano's:

1. **The voices**: for each part, three singers' "Row, Row, Row" with vibrato sang five names at the low and high ends of its range (altos at G3 and B♭4: rows 261, 973 and 1338; tenors at D3 and G4: rows 2059, 2783 and 3507; basses at E2 and G3: rows 1698, 2783 and 3143; a man's Row with vibrato is his spoken row's +6, of 1692, 1871, 2053, 2235, 2412, 2595, 2777, 2955, 3137, 3319 and 3501, and the fourth man has none). All 18 sang on their note, so they were judged by how much their loudness wobbled on a held note (the pitch repair can't take that out, and it's what made the soprano's long notes sound unsteady) and their harmonics against the noise between them (`librosa.effects.harmonic`): the altos' row 973 (the steadiest and cleanest woman, warm, and not the women's voice of before), the tenors' row 3507 (a man who sang in the women's octave: within 12 cents, clean at the top) and the basses' row 2783 (the steadiest and cleanest at E2). The two brightest men (rows 2059 and 1698) were the roughest, their harmonics 3 to 7 dB over the noise against 11 to 27. `voice_meta.py … <index> -12` for a man who sang in the men's octave (the tune's pitches an octave down), giving `solfa/alto_voice.json`, `tenor_voice.json` and `bass_voice.json`; the cuts are `voices/<part>_voice.wav` beside the model.
2. **Sung**: `syllables.py <dir> alto 55 58 61 64 67 70 73`, `… tenor 48 51 54 57 60 63 66 69` (as sung: tenors are written an octave higher) and `… bass 40 43 46 49 52 55 58 61`, every three semitones over the live songs' parts (altos G3 to D5, tenors B2 to A4, basses D2 to D4), about 6 minutes a pitch, all to the model's "score" control. Of 368 names one wasn't sung near its note (the tenors' F♯3 ta: that pitch sung again, `"seed": 4242` in its job), and one was rough (the basses' B♭3 se, found by `solfa/rough.py` after the build: 63% of its held vowel in its note's harmonics where every other name had 92 to 99%, its pitch reading between the note and 2.5 semitones above): that pitch was sung again the same way and only its se put into the cleaned file (the 0.15 s before its note to 0.27 s after it, with its vibrato speed; the first takes are kept as `tenor/tenor-54-seed12306.wav` and `bass-58-clean-seed12306.wav`).
3. **Cleaned** with the soprano's steady vibrato, 20 cents either way (`STEADY_VIBRATO`); most of the basses' speeds read slower than 5.2 Hz, so 5.2.
4. **Built** from one folder of the four parts (`solfa-names/assemble-parts.sh`, beside the renders: `clean-four/`, with the parts' `vibrato.json` merged). The women's and men's voices are no longer built: a part of no fixed voice (a plain Solo) is sung by the nearest of the four by pitch (`STAND_INS` in `src/audio/instruments.ts`, which still knows them, should they come back). Each name now starts on an AAC frame (1024 samples) in its file, as when its loop was tried through the codec alone, and a loop that ticks in the file is given its next choice and the file made again (up to five times): 0 of 496 loops tick, where 32 did placed anywhere. 496 names in 31 files, 3.7 MB. Then `python3 solfa/rough.py ../../public/sounds` (with the model's `venv`) lists any name whose held vowel isn't clean; "aw" names at the top of a voice can read an octave high to a pitch tracker (their note's own pitch 12 to 18 dB under its octave, against 5 to 10 for other names), but their odd harmonics are there: they sound at their note.

**Sung words** are in the app (the owner, 3 December 2026, after the third try: "it sounds really great… let's work with it… integrate it into the app… it has to also pass through the admin for each change"). Earlier, of the first trial: "the voices are not flowing well between the solfa notes and the pronunciation of the words needs serious improvement". Songs wait in the API's queue (`abu-api/src/domain/singing.ts`), and this Mac sings them:

- **The singer**: `solfa/singer.py`. Run it from `tools/soulx-singer` with `venv/bin/python <repo>/abu-app/scripts/sounds/solfa/singer.py` (add `--api http://127.0.0.1:8790 --once` with `SINGER_TOKEN=…` to test against `wrangler dev`).
  - It asks for the oldest song waiting every minute and sings it with the steps below: each part twice, then levelled to −20 dB over its sung stretches, made an AAC `.m4a` at 64 kbps (`afconvert`, 24 kHz like `click-aac-24000.m4a`, whose decoder silence the app allows for), and sent.
  - Its files beside the model: `singer-token` (SINGER_TOKEN, also the API's secret; never commit it), `voices/women_voice.wav` and `voices/men_voice.wav` (the VocalSet excerpts the `solfa/*_voice.json` describe), and `cmudict.dict` (the CMU Pronouncing Dictionary).
  - The Mac is kept awake while it sings (`caffeinate`).
  - It refuses a song tagged Igbo, Yoruba, Hausa, Latin or Pidgin, a song with no words, or one whose words aren't in the dictionary or have letters English lacks. It sends back why, for the admin.
- **Admin**: a song is queued when it goes live, and an admin can queue any song from its page (Sing the words). A recording sung waits for an admin, who hears it on the song's page, then puts it live or has it sung again with a note. A change to the song's music queues it again: the old recording stops being heard, because its notes no longer match.
- **The app**: the song's page downloads each part's recording and plays each note's stretch of it in time with the score (`src/audio/sung-words.ts`, `wordsNote` in `src/audio/engine.ts`; notes in a row cross-fade so the recording plays straight on). It does this only at the tempo it was sung at, in its key, and in the first verse. Otherwise the voices play the sound chosen.

The steps (also run by hand, for a trial). Run the Python steps from `tools/soulx-singer` with its `venv/bin/python`:

1. **The scores**: bundle with `../abu-api/node_modules/.bin/esbuild scripts/sounds/solfa/sing-score.ts --bundle --platform=node --format=cjs --tsconfig=tsconfig.json --outfile=<out>.js` (it uses the app's "@/" paths), then run `node <out>.js SONG.solfa cmudict.dict <dir> DOH`. It writes each part's scores and `meta.json` (the tempo, the lead-in, each part's voice). Notes are timed as the app's player times them at the song's starting tempo, rit., accel. and pauses included. The words come from the file, never typed. Their sounds come from the CMU Pronouncing Dictionary (`cmudict.dict`, https://github.com/cmusphinx/cmudict).
   - Each note carries only its own syllable's sounds. In the first trial each note carried the whole word, and the model had to guess where to split it.
   - Each syllable's first consonants come before the beat.
   - A breath is taken at the end of each phrase.
   - The song is cut into pieces only at breaths and rests.
2. **First pass**: `render.py` with `"control": "score"`. The model draws its own pitch line, and the words come out clearest.
3. **The repair**: `solfa/refine.py <dir>/<part>.json <first pass>.wav <dir2>/<part>.json`. It takes the first pass's pitch line and fills the gaps a voice shouldn't make (on m, l, d and vowels). It keeps the silences for s, t, f, h and rests, and the line's small dips, which tell the model where consonants go. It also puts every held note back on its written pitch (the owner, 3 December 2026: "Sometimes it misses the pitch, and the ending, it totally missed"). The first pass sings many notes 30–40 cents off and lets long ones sag, and the second pass sings whatever line it's given. So the line's slow drift is taken out, and only its quick movement, up to 20 cents, is kept.
4. **Second pass**: `render.py` with `"control": "melody"` on the repaired scores. The words are nearly as clear, and the voice flows from note to note.

Two checks:
- `solfa/flow.py <render.wav> <part.json>` measures the gap at each note change. Real singers' gaps are 0–10 ms, except on s, t, f, p and k.
- `solfa/words.py SONG.solfa <render.wav>...` measures how many words a speech recogniser understands. It uses Whisper small, English, downloaded once to `models/whisper`, and compares what it hears with the song file's W lines.
- `solfa/pitch.py <render.wav> <part.json> [<repaired part.json>]` measures where each held note lands, in cents from the written note, and what the line it was given said. Aim for within 10 cents; a choir hears 25 as out of tune. Its readings can jump an octave on a note; check one like that with `librosa.pyin` before believing it.

Results for Abide with Me, verse 1, from the first trial to this method:

| | First trial | This method |
|---|---|---|
| Words understood | 72–76% | 83–86% |
| Typical gap at a note change | 20–65 ms | 20–30 ms |

With the notes put back on pitch, 31 to 39 notes a part land within 10 cents of the written note, against 9 to 17 before; the soprano and alto had ended about 40 cents flat and now end on pitch. The words understood stayed between 76% and 90%.

Tried and dropped: a pitch line drawn from the notes. It flowed best (20 ms gaps), but words understood fell to 76%, with or without small dips added on voiced consonants.

Then:

- Bump `MANIFEST_VERSION` in `src/audio/instruments.ts` when the manifest changes, and `SOUNDS_VERSION` only when files already listed change.
- Bump `SOUNDS_VERSION` in `src/audio/instruments.ts`, so phones fetch the new files and not the copies they've kept.
- Update the sizes in `INSTRUMENTS` there, and the manifest's size (`MANIFEST_BYTES`). A test checks them against `public/sounds`.

The build is deterministic: rebuilt on 21 November 2026 with the new choir added, the piano, strings, old choir and clicks came out byte for byte as before. `--no-package-lock` keeps npm from adding a lock file to the repository.

## What the build does

- **Piano:** 16 notes, every 3 semitones from E♭2 to C6. Each is 4 s with a 0.6 s fade, mono, 44.1 kHz, 56 kbps CBR. Not looped: a piano note dies away.
- **Strings:** 14 notes, E2 to B5. Each is looped from 1.4 s to about 3.4 s, with the end chosen to match the start and a 0.25 s equal-power crossfade baked in. The loop's continuation runs 0.15 s past its end. Mono, 44.1 kHz, 56 kbps.
- **Choir** (`choir.mjs` does the preparing): 12 notes in two sets, every 4 semitones: the **women's** (`choir/women/`, B♭3 to F♯5, the altos' recordings and the sopranos' for the top) and the **men's** (`choir/men/`, B♭2 to F♯4, the basses' and the tenors' for the top). The player gives sopranos and altos the women's, tenors and basses the men's, and a part of no fixed voice (a plain Solo) whichever voice has a recording nearer the note. Each recording:
  - **Starts** where the singers come in (within 20 dB of their sustain), or, where the pitch is still moving there, where it has settled (within 15 cents of the note for 0.3 s), with a 40 ms fade-in. Many epic-choir samples were cut from VocalSet's scales and open with a slide of one or two semitones from the scale's last note, and most waver by 20 to 90 cents for their first half second: a one-beat note would play out of tune.
  - **Left and right** are mixed to mono.
  - **Loops** from 1.0 s after its start to about 1.6 s later, at the end that best matches the start, with a 0.25 s equal-power crossfade baked in and 0.15 s of the loop again after it (as the strings). Nine places to loop are kept, best first.
  - Is **resampled** to 32 kHz. The loop points stay in the source's own seconds: a loop of 44.1 kHz samples isn't a whole number of 32 kHz ones, and rounding each end to a whole sample (as the old choir's build did; harmless there, as FluidR3's samples are already 32 kHz) made bright notes tick.
  - Is **encoded at 48 kbps and checked through the codec**: decoded again, the last 60 ms before the loop's end joined to the loop's start as the player plays it, and the join's spikiest 2 ms compared with the file's own continuation (`wrapTest`). Whether a loop ticks depends on how the encoder codes the two places it joins, so it can't be told before encoding. If it ticks, the next place to loop is tried, and if every one does, 64 kbps (written as the note's `kbps`). The build stops if a note still ticks, and checks that a 64 kbps file's decoder delay is the 48 kbps click's.
  - Its **level** is set and its tuning measured, as below.
- **Choir 2:** 15 notes, E♭2 to A5, in `choir-old/`. Left and right are mixed to mono, and the SoundFont's own loop points are kept. Each file is the attack, one loop, then 0.15 s of the loop again, at 32 kHz and 48 kbps.
- **Level:** each instrument is scaled to peak at −1 dBFS.
- **The manifest** (`manifest.json`) lists each note with these fields:
  - its root (`midi`) and its loop in seconds of the file as encoded (to 0.1 µs: the player takes fractional loop points, and 5 decimals, up to 5 µs off, can tick on a bright note);
  - for the choir, `voice`: `women` or `men`;
  - `gain`, so each note plays at about the same loudness (RMS 0.3 over its first second; the synth plays at about 0.4), with no peak above 2. The recordings vary a lot: the violins are 12 dB under the cellos;
  - for the choirs, `cents`: how much higher to play it to be in tune. FluidR3's choir samples are up to 45 cents flat and the SoundFont doesn't correct them; epic-choir's are within about 10.
- **Trumpet** (`orchestra.mjs`): 9 notes, A3 to C6, every 3 or 4 semitones (Handel's trumpets in D play D4 to D6), the loud held notes without vibrato. Looped as the choir is (`loops` and `unroll` from `choir.mjs`, from about 1 s, a 0.25 s crossfade), each loop tested through the codec (`wrapTest`), and tuned by its loop (`cents`). Mono, 44.1 kHz, AAC at 56 kbps in `.m4a`.
- **Timpani** (`orchestra.mjs`): the five drums, F♯2 to F♯3, struck; each stroke 2.5 s with its last 0.6 s faded, not looped. The player lets a stroke ring on past its written note (`TIMPANI_RING_S` in `src/audio/engine.ts`) and plays a written-out roll's strokes lighter.
- **The AAC click** (`click-aac-44100.m4a`): as the MP3 clicks below. Browsers and Apple's decoder take the encoder's priming out of an `.m4a` (Chrome decodes the click at exactly 0.5 s), but the player measures it all the same.
- **Clicks:** `click-<rate>.mp3` is 1 s of silence with one click at exactly 0.5 s, encoded like the samples. MP3 decoders put different amounts of silence at the start (Chrome about 34.5 ms, Apple about 18 ms). Once on each phone, the player decodes the click, finds it, and moves every loop point and start by that much, so the loops don't click.
