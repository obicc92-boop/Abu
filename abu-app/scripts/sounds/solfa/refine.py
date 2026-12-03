"""The model's own pitch line from a score-mode render, made to flow and put on the notes:
venv/bin/python refine.py SCORE.json RENDER.wav OUT.json      (OUT: for the model's melody control)

- Flow: where the render goes unvoiced at a note change for no unvoiced consonant (on m, l, d, a vowel…), the pitch is
  carried through; its silences for s, t, f, h… and rests are kept.
- Pitch (the owner, 3 December 2026, on the second try: "Sometimes it misses the pitch, and the ending, it totally
  missed… so that they have a perfect pitch of all the notes"): the model's first pass sings many notes 30-40 cents
  off and lets long ones sag, and the second pass sings whatever line it's given. So each held note is put back on its
  written pitch: what the line does slowly (its offset, a sag) is taken out, and only its quick, small movement is
  kept (at most 20 cents either way). Around consonants and between notes the line keeps its shape (its small dips
  tell the model where consonants go), shifted to run from one written pitch to the next.
"""
import json, sys
import numpy as np, librosa

UNVOICED = {'P', 'T', 'K', 'F', 'TH', 'S', 'SH', 'HH', 'CH'}
SECONDS = {'P': .07, 'T': .07, 'K': .07, 'B': .05, 'D': .05, 'G': .05, 'F': .09, 'TH': .08, 'S': .1, 'SH': .1, 'HH': .06, 'CH': .09,
           'V': .06, 'DH': .05, 'Z': .07, 'ZH': .07, 'JH': .07, 'M': .06, 'N': .06, 'NG': .06, 'L': .05, 'R': .05, 'W': .05, 'Y': .05}
WOBBLE = 0.2   # semitones: the most a held note may move from its written pitch
SLOW = 15      # frames (300 ms): movement slower than this is drift, not life
is_vowel = lambda p: p[-1].isdigit()

def run(cs):
    s = 0
    for c in cs:
        if c not in UNVOICED: break
        s += SECONDS[c]
    return s

def smooth(x, n):
    """A moving average that leaves the ends in place."""
    if len(x) < 3: return np.full(len(x), np.mean(x))
    k = min(n, len(x) - (1 - len(x) % 2))
    pad = np.pad(x, (k // 2, k // 2), mode='edge')
    return np.convolve(pad, np.ones(k) / k, mode='valid')[:len(x)]

meta_path, wav, out_path = sys.argv[1:4]
y, sr = librosa.load(wav, sr=24000)
f0, voiced, _ = librosa.pyin(y, fmin=70, fmax=1000, sr=sr, frame_length=1920, hop_length=480, resolution=0.02)
f0 = np.where(voiced, f0, np.nan)
segs = json.load(open(meta_path))
filled = kept = fixed = 0
before, after = [], []
for seg in segs:
    base = round(seg['time'][0] / 1000 * 50)
    d = [float(x) for x in seg['duration'].split()]
    ph = seg['phoneme'].split()
    ty = [int(x) for x in seg['note_type'].split()]
    pitch = [int(x) for x in seg['note_pitch'].split()]
    frames = np.round(np.concatenate([[0], np.cumsum(d)]) * 50).astype(int)
    n = frames[-1]
    line = f0[base:base + n].copy()
    if len(line) < n: line = np.concatenate([line, np.full(n - len(line), np.nan)])
    want = np.full(n, np.nan)       # the written pitch, for sung frames
    may_rest = np.zeros(n, bool)    # frames where silence is right: rests and unvoiced consonants (±60 ms)
    bodies = []                     # each held note's body: after its consonants and glide, before its last 40 ms
    for i in range(len(d)):
        a, b = frames[i], frames[i + 1]
        if ph[i] == '<SP>':
            may_rest[a:b] = True
            continue
        want[a:b] = pitch[i]
        sounds = ph[i][3:].split('-')
        on = sounds[:next((k for k, p in enumerate(sounds) if is_vowel(p)), 0)] if ty[i] == 2 else []
        u = round(run(on) * 50)
        if u: may_rest[max(0, a - 3):a + u + 3] = True
        last = i + 1 >= len(d) or ph[i + 1] == '<SP>' or ty[i + 1] == 2
        if last:
            rev = sounds[::-1]
            coda = rev[:next((k for k, p in enumerate(rev) if is_vowel(p)), 0)]
            u = round(run(coda) * 50)
            if u: may_rest[b - u - 3:b + 3] = True
        start = a + round(sum(SECONDS.get(c, .06) for c in on) * 50) + 3
        end = b - 2
        if end - start < 3:
            start, end = a + (b - a) // 3, max(a + (b - a) // 3 + 1, b - (b - a) // 4)
        bodies.append((i, start, end))
    midi = 69 + 12 * np.log2(line / 440)
    stray = ~np.isnan(midi) & ~np.isnan(want) & (np.abs(midi - want) > 2)
    fixed += int(stray.sum()); midi[stray] = want[stray]
    sung = ~np.isnan(want)
    # Carry the pitch through gaps where silence isn't right: from the voiced frames either side, else the note.
    gap = sung & np.isnan(midi) & ~may_rest
    idx = np.arange(n)
    ok = ~np.isnan(midi)
    if ok.any():
        midi[gap] = np.interp(idx[gap], idx[ok], midi[ok])
    filled += int(gap.sum())
    still = sung & np.isnan(midi) & ~may_rest
    midi[still] = want[still]
    kept += int((sung & np.isnan(midi)).sum())

    # On the notes: a correction (offset and drift) found on each body, carried smoothly between bodies.
    corr = np.full(n, np.nan)
    new = midi.copy()
    for i, s, e in bodies:
        r = midi[s:e] - pitch[i]
        good = ~np.isnan(r)
        if not good.any():
            corr[s:e] = 0
            continue
        before.append(np.median(r[good]) * 100)
        r = np.interp(np.arange(len(r)), np.flatnonzero(good), r[good])
        slow = smooth(r, SLOW)
        corr[s:e] = slow
        new[s:e] = np.where(np.isnan(midi[s:e]), np.nan, pitch[i] + np.clip(r - slow, -WOBBLE, WOBBLE))
    have = ~np.isnan(corr)
    if have.any():
        c = np.interp(idx, idx[have], corr[have])
        between = sung & ~have & ~np.isnan(midi)
        new[between] = midi[between] - c[between]
    # Nothing strays: a glide stays between the two notes it joins, anything else near its note.
    for i in range(len(d)):
        if ph[i] == '<SP>': continue
        a, b = frames[i], frames[i + 1]
        prev = pitch[i - 1] if i > 0 and ph[i - 1] != '<SP>' else pitch[i]
        lo, hi = min(prev, pitch[i]) - 0.3, max(prev, pitch[i]) + 0.3
        new[a:min(b, a + 6)] = np.clip(new[a:min(b, a + 6)], lo, hi)
        new[a + 6:b] = np.clip(new[a + 6:b], pitch[i] - 0.3, pitch[i] + 0.3)
    for i, s, e in bodies:
        x = new[s:e]; x = x[~np.isnan(x)]
        if len(x): after.append((np.median(x) - pitch[i]) * 100)
    hz = np.where(np.isnan(new) | ~sung, 0.0, 440 * 2 ** ((new - 69) / 12))
    hz = np.concatenate([hz, hz[-1:], hz[-1:]])
    seg['f0'] = ' '.join(f'{x:.1f}' for x in hz)
json.dump(segs, open(out_path, 'w'), indent=1)
b, a = np.abs(before), np.abs(after)
print(f'{out_path}: {filled} frames carried through ({filled * 20} ms), {kept} kept silent for consonants, {fixed} strays set to the note;'
      f' notes within 10 cents {np.sum(b <= 10)}/{len(b)} -> {np.sum(a <= 10)}/{len(a)}, worst {b.max():.0f} -> {a.max():.0f} cents')
