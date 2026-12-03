"""The model's own pitch line from a score-mode render, made to flow: python refine.py SCORE.json RENDER.wav OUT.json
Where the render goes unvoiced at a note change for no unvoiced consonant (on m, l, d, a vowel…), the pitch is carried
through; its silences for s, t, f, h… and rests are kept, and so is the rest of its line (its small dips on consonants
tell the model where they go). Where the line strays over 2 semitones from the note (a misread octave), the note's
pitch is used. The result is for the model's melody control."""
import json, sys
import numpy as np, librosa

UNVOICED = {'P', 'T', 'K', 'F', 'TH', 'S', 'SH', 'HH', 'CH'}
SECONDS = {'P': .07, 'T': .07, 'K': .07, 'F': .09, 'TH': .08, 'S': .1, 'SH': .1, 'HH': .06, 'CH': .09}
is_vowel = lambda p: p[-1].isdigit()

def run(cs):
    s = 0
    for c in cs:
        if c not in UNVOICED: break
        s += SECONDS[c]
    return s

meta_path, wav, out_path = sys.argv[1:4]
y, sr = librosa.load(wav, sr=24000)
f0, voiced, _ = librosa.pyin(y, fmin=70, fmax=1000, sr=sr, frame_length=1920, hop_length=480)
f0 = np.where(voiced, f0, np.nan)
segs = json.load(open(meta_path))
filled = kept = fixed = 0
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
    want = np.full(n, np.nan)       # the note's pitch, for sung frames
    may_rest = np.zeros(n, bool)    # frames where silence is right: rests and unvoiced consonants (±60 ms)
    for i in range(len(d)):
        a, b = frames[i], frames[i + 1]
        if ph[i] == '<SP>':
            may_rest[a:b] = True
            continue
        want[a:b] = pitch[i]
        sounds = ph[i][3:].split('-')
        if ty[i] == 2:
            on = sounds[:next((k for k, p in enumerate(sounds) if is_vowel(p)), 0)]
            u = round(run(on) * 50)
            if u: may_rest[max(0, a - 3):a + u + 3] = True
        last = i + 1 >= len(d) or ph[i + 1] == '<SP>' or ty[i + 1] == 2
        if last:
            rev = sounds[::-1]
            coda = rev[:next((k for k, p in enumerate(rev) if is_vowel(p)), 0)]
            u = round(run(coda) * 50)
            if u: may_rest[b - u - 3:b + 3] = True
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
    hz = np.where(np.isnan(midi) | ~sung, 0.0, 440 * 2 ** ((midi - 69) / 12))
    hz = np.concatenate([hz, hz[-1:], hz[-1:]])
    seg['f0'] = ' '.join(f'{x:.1f}' for x in hz)
json.dump(segs, open(out_path, 'w'), indent=1)
print(f'{out_path}: {filled} frames carried through ({filled * 20} ms), {kept} kept silent for consonants, {fixed} strays set to the note')
