"""The sol-fa names' renders made ready to build (the owner, 3 December 2026: "it is not on perfect pitch and the solfa
pronounciation is not smoot yet… some friction in the pronounciation and sharp S sound for soh and t or tah").

Measured on the 240 names first sung: for their first tenth of a second the voice was 30 to 45 cents off the note
(r and le up to 80), mostly sliding up into it, and its held part wandered by about 20 cents either way; the s of soh
hissed for about a quarter of a second before the vowel (all of it above 4 kHz), t and f for a tenth. The player
started each name with its consonant on the beat, so the vowel came late behind the hiss.

For each name in a render (sung at one note: syllables.py), this
 1. puts its voice on the note: the pitch measured every 5 ms (pYIN), and the sound played a little faster or slower
    as it goes (a varying resample, as a tape run faster raises the pitch), so the slide into the note and the slow
    wandering go and the voice sits on the note from its start, its vibrato left as sung (FIX_S, SLOW_S);
 2. shortens and softens its consonant: s 0.09 s, f 0.07 s (each faded in), t its burst and the end of its breath;
    their highs above 5 kHz turned down (the sharpness), and the hiss itself quieter;
 3. brings its voice in firmly (LIFT_DB under the held vowel from its start, not from near silence), so a line of
    names flows from one into the next with no gap like a breath;
 4. places it so its voice starts exactly where the score's note does, its consonant before, silence around.
A name whose voice isn't found within half an octave of its note is left out (silence): at the women's G5 the model
sang most names an octave low, or with a strong sound an octave below (two notes at once), which the first build's
check (by the period near the note's) let through: sopranos' high notes were sung an octave down.
solfa.mjs then builds from these, writing where each name's voice starts (`vowel`) so the player sings the consonant
before the beat and the vowel on it.

   venv/bin/python clean.py <rendersDir> <outDir>     (from tools/soulx-singer, with its Python)
     rendersDir holds <voice>-<midi>.wav (24 kHz) and targets/<voice>-<midi>.json; outDir gets the same.
"""
import json
import os
import shutil
import sys

import librosa
import numpy as np
import soundfile as sf
from scipy.signal import butter, filtfilt, medfilt

SR = 24000
HOP = 120  # 5 ms
FRAME = HOP / SR
SUNG = {'en_D-OW1': 'd', 'en_R-EY1': 'r', 'en_M-IY1': 'm', 'en_F-AA1': 'f', 'en_S-OW1': 's', 'en_L-AA1': 'l', 'en_T-IY1': 't', 'en_D-IY1': 'de',
        'en_R-IY1': 're', 'en_F-IY1': 'fe', 'en_S-IY1': 'se', 'en_L-IY1': 'le', 'en_R-AO1': 'ra', 'en_M-AO1': 'ma', 'en_L-AO1': 'lo', 'en_T-AO1': 'ta'}
# Before the note: what's looked at for its consonant; after its end, for its fade.
BEFORE, AFTER = 0.3, 0.25
# Hissed consonants: how much is kept before the voice (s), faded in over (s), how much quieter (dB), and its highs
# above SHELF_HZ quieter again (dB).
HISS = {'s': (0.09, 0.04, -5.0, -6.0), 'se': (0.09, 0.04, -5.0, -6.0), 'f': (0.07, 0.03, -3.0, -4.0), 'fe': (0.07, 0.03, -3.0, -4.0)}
# t: its burst, then the end of its breath into the voice, if longer than BURST_MAX: a short, unaspirated t, as te is
# sung in sol-fa, not the English "tsee" the model sang (the owner, 3 December 2026, after the first repair: "some
# consonants of the solfa like t is still sounding very sharp"; it was 0.05 s, its highs 15 dB under the vowel).
T_NAMES = {'t', 'ta'}
BURST, BREATH, BURST_MAX, T_GAIN, T_SHELF = 0.015, 0.015, 0.035, -6.0, -10.0
# No consonant's highs (above SPLIT_HZ) louder than this against its vowel, over its loudest 5 ms: the hissed ones
# (s, f) CONS_CAP_DB, the rest (t, d…) PLOSIVE_CAP_DB, which doh's d is by itself (the owner, after the t was first
# softened: "te and de still sounds a bit sharp"; their t and d were about -25, doh's d -30, the s's -22).
CONS_CAP_DB = -24.0
PLOSIVE_CAP_DB = -30.0
SPLIT_HZ = 3000
# The names sung in "ee" (te, de, re, fe, se, le, me): a bright vowel, its 2 to 4 kHz up to 10 dB stronger than doh's
# or soh's (the men's most), which pierces. Turned down there by EE_CUT_DB, as a choir sings "ee" darker and rounder.
EE_NAMES = {'t', 'de', 're', 'fe', 'se', 'le', 'm'}
# Halved on 4 December 2026 (-5 before): with the rest of the clean-up, the soprano had 4 to 6 dB less there than the
# model sang and than real women singers (the owner: the soprano "doesn't sound so great and like a human soprano").
EE_BAND, EE_CUT_DB = (2000, 4500), -2.5
# Other names (a voice from the start: d, r, m, l…): no more than this before the voice is kept.
VOICED_KEEP = 0.04
SHELF_HZ = 5000
# The consonant: what's louder than this under the vowel, running back from the voice's start.
CONSONANT_DB = -30.0
# Pitch readings further from the note than this are taken as mistakes (an octave, a breath) and passed over.
WILD = 150.0
# How loud the sound an octave below the note may be, against the note, before the name is left out as rough.
SUB_DB = -25.0
# Each name was sung alone after a rest, so its voice comes in from near silence (20 to 38 dB under its held vowel,
# reaching 3 dB under only after about 0.1 s): in a line of names that's a gap at every note, like a breath (the owner,
# 3 December 2026: "there is still small pause in between… It seems as if they are breathing in between notes"). Its
# first LIFT_S is brought up to no more than LIFT_DB under the vowel (by LIFT_MAX at most), as a voice already singing
# goes into its next name; the consonant before the voice (s, t, f) is left as it is. Only its body is (below
# SPLIT_HZ): lifted whole, the breath at a voice's start came up too, and te and de started sharp (their highs 5 and 8
# dB louder). Its highs there are kept no brighter than the held vowel's own.
LIFT_S, LIFT_DB, LIFT_MAX = 0.15, -8.0, 18.0
# The pitch put right fully only where the voice comes in (its slide up into the note), then only its slow drift, so
# the vibrato stays: putting everything slower than 40 ms right (until 4 December 2026) held every note dead still, 0
# cents of movement where real women singers have 5 to 12 without vibrato and a soprano 50 to 90 with it, which sounds
# made by a machine (the owner: the soprano "doesn't sound so great and like a human soprano"). Fully until FIX_S into
# the voice, slow only from FIX_S + BLEND_S; slow drift is the pitch averaged over SLOW_S (a vibrato's cycle or so).
FIX_S, BLEND_S, SLOW_S = 0.08, 0.1, 0.24
# How much of the vibrato is kept: the soprano's voice swings about 80 cents either way, an opera singer's; a choir's
# soprano sings narrower. A little over half (about 45) was still "a little bit too much" (the owner, 4 December 2026,
# hearing it: "this sounds more natural… the vibrato is a little bit too much… tune it down"), so about 30.
VIBRATO_KEEP = 0.35
# The parts' vibrato made steady, in cents either way (the owner, 4 December 2026, of the sopranos': "reduce the vibrato to 20…
# when the soprano has to stretch the voice… the vibrato is really kind of unsteady"): the model's own swung 35 to 43
# cents peak to trough, its depth changing 7 to 14 cents from one cycle to the next (most at F5) and its speed 0.5 to
# 0.8 Hz, and a long note repeats a half second of it. Now each note's voice is put on the note and given an even
# vibrato of this depth at the speed it sang (`vibrato_rate`), growing in from VIB_FROM over VIB_GROW s, as a
# singer's does: a long note's loop is then whole cycles of it, at full depth (solfa.mjs, from vibrato.json, which
# says each name's speed). The altos, tenors and basses the same, from the same day ("Continue with other parts").
# Other voices (the women's and men's of before) as VIBRATO_KEEP says.
STEADY_VIBRATO = {'soprano': 20.0, 'alto': 20.0, 'tenor': 20.0, 'bass': 20.0}
VIB_FROM, VIB_GROW = 0.2, 0.3
VIB_RATES = (5.2, 6.5)


def db(v):
    return 10 ** (v / 20)


def shelf(x, cut_db):
    """Highs above SHELF_HZ turned down by cut_db, with no change of phase (the lows untouched)."""
    if len(x) < 32:
        return x * db(cut_db)
    b, a = butter(2, SHELF_HZ / (SR / 2))
    low = filtfilt(b, a, x, padlen=min(len(x) - 1, 3 * max(len(a), len(b))))
    return low + (x - low) * db(cut_db)


def fade_in(x, seconds):
    n = min(len(x), int(seconds * SR))
    if n > 1:
        x = x.copy()
        x[:n] *= np.sin(np.linspace(0, np.pi / 2, n)) ** 2
    return x


def resample_at(x, pos):
    """x read at the fractional places pos, by windowed sinc (16 taps)."""
    i0 = np.floor(pos).astype(int)
    frac = pos - i0
    taps = np.arange(-7, 9)
    idx = i0[:, None] + taps[None, :]
    d = frac[:, None] - taps[None, :]
    w = np.sinc(d) * (0.5 + 0.5 * np.cos(np.pi * np.clip(d / 8, -1, 1)))
    xs = np.take(x, np.clip(idx, 0, len(x) - 1)) * ((idx >= 0) & (idx < len(x)))
    return (xs * w).sum(axis=1).astype(np.float32)


def split(x):
    """x as its body (below SPLIT_HZ) and its highs, with no change of phase, adding up to x."""
    if len(x) < 32:
        return x, np.zeros_like(x)
    b, a = butter(2, SPLIT_HZ / (SR / 2))
    low = filtfilt(b, a, x, padlen=min(len(x) - 1, 3 * max(len(a), len(b))))
    return low, x - low


def lifted(v):
    """The voice v (from where it starts): its body's first LIFT_S brought up to LIFT_DB under its held vowel's, its
    highs there no brighter than the held vowel's."""
    k = int(0.01 * SR)
    env = lambda z: np.sqrt(np.convolve(z ** 2, np.ones(k) / k, mode='same'))
    n = min(len(v), int(LIFT_S * SR))
    # Back to the voice as sung over the last 50 ms, each gain smoothed over 5 ms so it never flutters.
    taper = np.clip((n - np.arange(n)) / (0.05 * SR), 0, 1)
    smooth = lambda g: np.convolve(np.pad(1 + (g - 1) * taper, (60, 60), mode='edge'), np.ones(120) / 120, mode='same')[60:-60]
    low, high = split(v)
    out = []
    for part, lo, hi in ((low, 0.0, LIFT_MAX), (high, -18.0, 0.0)):
        e = env(part)
        held = np.median(e[int(0.25 * SR): int(0.6 * SR)])
        aim = held * (db(LIFT_DB) if hi > 0 else 1)
        g = np.clip(aim / (e[:n] + 1e-12), db(lo), db(hi))
        part = part.copy()
        part[:n] *= smooth(g)
        out.append(part)
    return (out[0] + out[1]).astype(np.float32)


def darker(v):
    """An "ee" voice with its 2 to 4.5 kHz turned down by EE_CUT_DB, with no change of phase."""
    if len(v) < 32:
        return v
    b, a = butter(2, [EE_BAND[0] / (SR / 2), EE_BAND[1] / (SR / 2)], btype='band')
    band = filtfilt(b, a, v, padlen=min(len(v) - 1, 3 * max(len(a), len(b))))
    return (v - band * (1 - db(EE_CUT_DB))).astype(np.float32)


def capped(cons, vowel_rms, cap=CONS_CAP_DB):
    """A consonant with its highs brought down until their loudest 5 ms are `cap` dB under the vowel, if over."""
    low, high = split(cons)
    k = int(0.005 * SR)
    if len(high) < k:
        return cons
    peak = max(np.sqrt(np.mean(high[i:i + k] ** 2)) for i in range(0, len(high) - k + 1, k // 2))
    over = 20 * np.log10(peak / vowel_rms + 1e-12) - cap
    return (low + high * db(-over)).astype(np.float32) if over > 0 else cons


def on_the_note(v, cents):
    """The voice v (from where it starts), played faster or slower as it goes so that what it sang at `cents` (from the
    note, a reading every HOP samples) sounds on the note."""
    rate_frames = 2 ** (-cents / 1200)
    centres = np.arange(len(cents)) * HOP
    rate = lambda p: np.interp(p, centres, rate_frames)
    n = np.arange(len(v), dtype=float)
    pos = np.concatenate([[0.0], np.cumsum(rate(n))[:-1]])
    pos = np.concatenate([[0.0], np.cumsum(rate(pos))[:-1]])
    pos = pos[pos < len(v) - 8]
    return resample_at(v, pos)


def vibrato_rate(c):
    """The speed (Hz) of the vibrato in a held pitch line `c` (cents, a reading every HOP), within VIB_RATES."""
    w = int(SLOW_S / FRAME)
    if len(c) < 3 * w:
        return 5.8
    d = c - np.convolve(np.pad(c, (w, w), mode='edge'), np.ones(w) / w, mode='same')[w:-w]
    spec = np.abs(np.fft.rfft(d * np.hanning(len(d)), n=8192))
    fr = np.fft.rfftfreq(8192, FRAME)
    band = (fr >= 4.0) & (fr <= 8.0)
    return float(np.clip(fr[band][np.argmax(spec[band])], *VIB_RATES))


def clean_name(x, name, midi, who=''):
    """One name's stretch (BEFORE s before its note to AFTER s after it): its consonant and its voice, the voice on the
    note. Returns (consonant, voice, report)."""
    hz = librosa.midi_to_hz(midi)
    # Read from well below the note, so a voice an octave low is seen as one (not by its second harmonic, on the note).
    f0, voiced, _ = librosa.pyin(x, fmin=hz / 2.2, fmax=hz * 1.5, sr=SR, frame_length=2048 if midi < 50 else 1024, hop_length=HOP)
    cents = 1200 * np.log2(np.where(np.isfinite(f0), f0, hz) / hz)
    note = int(BEFORE / FRAME)
    sung = cents[note + int(0.2 / FRAME): note + int(0.8 / FRAME)][voiced[note + int(0.2 / FRAME): note + int(0.8 / FRAME)]]
    if len(sung) and np.median(sung) < -600:
        return None, None, f'sung {-round(float(np.median(sung)))} cents low'
    # Rough: a voice with a strong sound an octave below its note sounds two notes at once (the women's G5: an octave
    # below as loud as the note, or within 25 dB of it, where E flat 5's is 65 to 85 dB under; the men's lowest notes 34 to 40 dB under, kept).
    held = x[note * HOP + int(0.2 * SR): note * HOP + int(1.0 * SR)]
    spec = np.abs(np.fft.rfft(held * np.hanning(len(held))))
    fr = np.fft.rfftfreq(len(held), 1 / SR)
    peak = lambda f: spec[(fr > f * 0.94) & (fr < f * 1.06)].max()
    below = 20 * np.log10(peak(hz / 2) / peak(hz))
    if below > SUB_DB:
        return None, None, f'rough: an octave below it {below:+.0f} dB against the note'
    ok = voiced & np.isfinite(f0) & (np.abs(cents) < WILD)
    # The voice starts at the first reading near the note's start that most of the next 60 ms agree with.
    start = None
    for k in range(max(0, note - int(0.15 / FRAME)), min(len(ok) - 12, note + int(0.15 / FRAME))):
        if ok[k] and ok[k:k + 12].sum() >= 10:
            start = k
            break
    if start is None:
        return None, None, 'no voice found near the note'
    von = start * HOP
    # The voice's pitch from its start to its last good reading, gaps filled, then held.
    last = start + int(np.nonzero(ok[start:])[0][-1])
    k = np.arange(start, len(cents))
    good = k[ok[start:]]
    c = np.interp(k, good, cents[good])
    c[k > last] = cents[last]
    c = np.convolve(medfilt(c, 5), np.ones(5) / 5, mode='same')
    c[:2], c[-2:] = c[2], c[-3]
    w = int(SLOW_S / FRAME)
    slow = np.convolve(np.pad(c, (w, w), mode='edge'), np.ones(w) / w, mode='same')[w:-w]
    t = np.arange(len(c)) * FRAME
    rate = None
    if who in STEADY_VIBRATO:
        # On the note throughout, with an even vibrato at the speed it sang: what it sang at c sounds at `steady`.
        rate = vibrato_rate(c[int(0.25 / FRAME): last - start + 1])
        depth = STEADY_VIBRATO[who] * np.clip((t - VIB_FROM) / VIB_GROW, 0, 1)
        steady = depth * np.sin(2 * np.pi * rate * np.maximum(t - VIB_FROM, 0))
        c = c - steady
    else:
        full = np.clip(1 - (t - FIX_S) / BLEND_S, 0, 1)
        c = full * c + (1 - full) * (slow + (1 - VIBRATO_KEEP) * (c - slow))
    voice = lifted(on_the_note(x[von:], c))
    # The consonant: running back from the voice while louder than CONSONANT_DB under the vowel (gaps of 10 ms allowed).
    vowel = x[von + int(0.1 * SR): von + int(0.5 * SR)]
    floor = np.sqrt(np.mean(vowel ** 2)) * db(CONSONANT_DB)
    rms = lambda a, b: np.sqrt(np.mean(x[max(0, a):b] ** 2)) if b > max(0, a) else 0.0
    c0, gap, f = von, 0, von
    while f - HOP >= 0 and gap <= 2:
        f -= HOP
        if rms(f, f + HOP) > floor:
            c0, gap = f, 0
        else:
            gap += 1
    cons = x[c0:von]
    was = len(cons) / SR
    if name in HISS:
        keep, fade, gain, cut = HISS[name]
        cons = fade_in(shelf(cons[-int(keep * SR):], cut), fade) * db(gain)
    elif name in T_NAMES:
        if len(cons) > BURST_MAX * SR:
            a, b, xf = cons[: int((BURST + 0.01) * SR)], cons[-int(BREATH * SR):], int(0.01 * SR)
            t = np.linspace(0, 1, xf)
            cons = np.concatenate([a[:-xf], a[-xf:] * np.cos(t * np.pi / 2) + b[:xf] * np.sin(t * np.pi / 2), b[xf:]])
        cons = fade_in(shelf(cons, T_SHELF), 0.003) * db(T_GAIN)
    else:
        cons = fade_in(cons[-int(VOICED_KEEP * SR):], 0.005)
    cons = capped(cons, np.sqrt(np.mean(vowel ** 2)), CONS_CAP_DB if name in HISS else PLOSIVE_CAP_DB)
    if name in EE_NAMES:
        voice, cons = darker(voice), darker(cons)
    off = cents[start:start + int(0.1 / FRAME)][ok[start:start + int(0.1 / FRAME)]]
    held = cents[start + int(0.25 / FRAME): start + int(0.75 / FRAME)][ok[start + int(0.25 / FRAME): start + int(0.75 / FRAME)]]
    report = dict(start_off=round(float(np.median(off)) if len(off) else 0), held_off=round(float(np.median(held)) if len(held) else 0),
                  wander=round(float(np.std(held)) if len(held) else 0), consonant_was=round(was, 3), consonant_now=round(len(cons) / SR, 3))
    if rate:
        report['vibrato_hz'] = round(rate, 4)
    return cons.astype(np.float32), voice, report


def main():
    src, out = sys.argv[1], sys.argv[2]
    os.makedirs(os.path.join(out, 'targets'), exist_ok=True)
    reports = []
    for f in sorted(os.listdir(src)):
        if not (f.endswith('.wav') and f.split('-')[0] in ('soprano', 'alto', 'tenor', 'bass', 'women', 'men')):
            continue
        voice_name, midi = f[:-4].split('-')
        midi = int(midi)
        y, sr = sf.read(os.path.join(src, f), dtype='float32')
        assert sr == SR, f'{f}: {sr} Hz'
        if y.ndim > 1:
            y = y.mean(axis=1)
        shutil.copy(os.path.join(src, 'targets', f[:-4] + '.json'), os.path.join(out, 'targets', f[:-4] + '.json'))
        score = json.load(open(os.path.join(src, 'targets', f[:-4] + '.json')))
        clean = np.zeros(len(y) + SR, dtype=np.float32)
        for seg in score:
            t = seg['time'][0] / 1000
            for ph, d in zip(seg['phoneme'].split(), map(float, seg['duration'].split())):
                begin = t
                t += d
                name = SUNG.get(ph)
                if not name:
                    continue
                a = int(round((begin - BEFORE) * SR))
                x = y[a: int(round((begin + d + AFTER) * SR))]
                cons, voice, report = clean_name(x, name, midi, voice_name)
                if cons is None:
                    # Not sung near its note (at the women's G5 the model sang several names an octave low): left out,
                    # so the player sings that name with its nearest other recording.
                    print(f'  {voice_name} {midi} {name}: {report}, left out')
                    reports.append(dict(voice=voice_name, midi=midi, name=name, left_out=report))
                    continue
                # The voice from the note's start, faded out where the stretch ends; the consonant just before.
                at = int(round(begin * SR))
                n = min(len(voice), int(round((d + AFTER) * SR)))
                v = voice[:n].copy()
                v[-int(0.03 * SR):] *= np.linspace(1, 0, int(0.03 * SR))
                clean[at:at + n] += v
                clean[at - len(cons):at] += cons
                reports.append(dict(voice=voice_name, midi=midi, name=name, **report))
        sf.write(os.path.join(out, f), clean[: len(y)], SR, subtype='FLOAT')
        print(f'{f}: done')
    json.dump(reports, open(os.path.join(out, 'clean-report.json'), 'w'), indent=0)
    # Each steady vibrato's speed, for solfa.mjs to loop whole cycles of it: {"soprano-72": {"d": 6.21, …}}.
    speeds = {}
    for r in reports:
        if r.get('vibrato_hz'):
            speeds.setdefault(f"{r['voice']}-{r['midi']}", {})[r['name']] = r['vibrato_hz']
    if speeds:
        json.dump(speeds, open(os.path.join(out, 'vibrato.json'), 'w'), indent=1)
    by = {}
    for r in reports:
        if 'left_out' in r:
            continue
        by.setdefault(r['name'], []).append(r)
    print('name  start off  held off  wander  consonant was -> now (medians, cents and seconds)')
    for name, rs in by.items():
        m = lambda k: float(np.median([abs(r[k]) if 'off' in k else r[k] for r in rs]))
        print(f'{name:4} {m("start_off"):8.0f} {m("held_off"):9.0f} {m("wander"):7.1f}   {m("consonant_was"):.3f} -> {m("consonant_now"):.3f}')


if __name__ == '__main__':
    main()
