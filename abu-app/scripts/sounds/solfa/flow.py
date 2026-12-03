"""How a render flows from note to note: for each change of note inside a phrase (both sung), how long the voice goes
quiet (15 dB below the two notes), how deep the dip is, and how long the pitch takes to get from one note to the next.
venv/bin/python flow.py RENDER.wav TARGET.json   (real singers: a gap of 0-10 ms but on s, t, f, p, k; the first
words trial: 40-65 ms)"""
import json, sys
import numpy as np, librosa

wav, meta = sys.argv[1], sys.argv[2]
y, sr = librosa.load(wav, sr=24000)
hop = 240  # 10 ms
rms = librosa.feature.rms(y=y, frame_length=960, hop_length=hop)[0]
db = 20 * np.log10(np.maximum(rms, 1e-6))
f0, vflag, _ = librosa.pyin(y, fmin=70, fmax=1000, sr=sr, frame_length=1920, hop_length=hop)
midi = 69 + 12 * np.log2(f0 / 440)
fr = lambda s: int(round(s * 100))
dips, glides, seams, bodies_sd, gaps = [], [], [], [], []
for seg in json.load(open(meta)):
    t0 = seg['time'][0] / 1000
    d = [float(x) for x in seg['duration'].split()]
    p = [int(x) for x in seg['note_pitch'].split()]
    ph = seg['phoneme'].split()
    ty = [int(x) for x in seg['note_type'].split()]
    at = np.concatenate([[0], np.cumsum(d)]) + t0
    for i in range(len(d)):
        if ph[i] != '<SP>' and d[i] > 0.6:
            a, b = fr(at[i] + 0.25), fr(at[i + 1] - 0.1)
            m = midi[a:b]; m = m[~np.isnan(m)]
            if len(m) > 10: bodies_sd.append(np.std(m) * 100)
        if i + 1 >= len(d) or ph[i] == '<SP>' or ph[i + 1] == '<SP>': continue
        c = at[i + 1]
        body = np.concatenate([db[fr(c - 0.3):fr(c - 0.12)], db[fr(c + 0.12):fr(c + 0.3)]])
        dip = np.median(body) - db[fr(c - 0.12):fr(c + 0.12)].min()
        w = db[fr(c - 0.3):fr(c + 0.3)]
        quiet = w < np.median(body) - 15
        run = best = 0
        for q in quiet:
            run = run + 1 if q else 0
            best = max(best, run)
        gaps.append(best * 10)
        dips.append((dip, ty[i + 1], round(c, 2), best * 10, ph[i + 1].split('-')[0].replace('en_', '')))
        if p[i] != p[i + 1]:
            w = midi[fr(c - 0.3):fr(c + 0.3)]
            near_old = np.where(np.abs(w - p[i]) < 0.5)[0]; near_new = np.where(np.abs(w - p[i + 1]) < 0.5)[0]
            if len(near_old) and len(near_new):
                leave = near_old[near_old < (near_new.max())].max() if (near_old < near_new.max()).any() else None
                arrive = near_new[near_new > leave].min() if leave is not None and (near_new > leave).any() else None
                if arrive is not None: glides.append((arrive - leave) * 10)
    seams.append(round(seg['time'][1] / 1000, 2))
dv = np.array([x[0] for x in dips])
print(f'{wav.split("/")[-1]}: {len(dips)} note changes inside phrases')
print(f'  loudness dip at the change: median {np.median(dv):.1f} dB, over 12 dB at {np.sum(dv > 12)} ({100*np.mean(dv>12):.0f}%), over 20 dB at {np.sum(dv > 20)}')
for t in (2, 3):
    sel = np.array([x[0] for x in dips if x[1] == t])
    if len(sel): print(f'  {"new syllable" if t == 2 else "same word"}: median dip {np.median(sel):.1f} dB over {len(sel)}')
if glides: print(f'  pitch move between notes: median {np.median(glides):.0f} ms (range {min(glides):.0f}-{max(glides):.0f})')
if bodies_sd: print(f'  pitch wobble on long notes (vibrato or unsteadiness): median {np.median(bodies_sd):.0f} cents')
g = np.array(gaps)
print(f'  gap (15 dB down) at each change: median {np.median(g):.0f} ms, over 120 ms at {np.sum(g > 120)} ({100*np.mean(g>120):.0f}%), over 200 ms at {np.sum(g > 200)}')
print('  longest gaps (ms, next sound, s):', sorted([(x[3], x[4], x[2]) for x in dips], reverse=True)[:10])
print('  worst dips (dB, type, s):', sorted(dips, reverse=True)[:8])
print('  4-bar seams at', seams[:-1])
