"""Where each sung note lands, in cents from the written note: the render, and the pitch line it was given.
venv/bin/python pitch.py RENDER.wav SCORE.json [LINE.json]   (LINE: the melody-control scores with the f0 it followed)
Each held note is measured on its body (after its first 150 ms, before its last 50), every 10 ms, to a cent or so.
In a choir, a note 25 cents off is heard as out of tune; the aim is within 10."""
import json, sys
import numpy as np, librosa

wav, score = sys.argv[1], sys.argv[2]
line = json.load(open(sys.argv[3])) if len(sys.argv) > 3 else None
y, sr = librosa.load(wav, sr=24000)
f0 = librosa.yin(y, fmin=70, fmax=1000, sr=sr, frame_length=1920, hop_length=240)
out = 69 + 12 * np.log2(f0 / 440)
notes = []
for k, seg in enumerate(json.load(open(score))):
    t0 = seg['time'][0] / 1000
    given = None
    if line:
        g = np.array([float(x) for x in line[k]['f0'].split()])
        given = np.where(g > 0, 69 + 12 * np.log2(np.maximum(g, 1) / 440), np.nan)
    t = t0
    for d, ph, p in zip(seg['duration'].split(), seg['phoneme'].split(), seg['note_pitch'].split()):
        d = float(d)
        if ph != '<SP>' and d > 0.15:
            a, b = t + min(0.15, d * 0.3), t + d - 0.05
            x = out[int(a * 100):int(b * 100)]; x = x[~np.isnan(x)]
            gl = None
            if given is not None:
                z = given[int((a - t0) * 50):int((b - t0) * 50)]; z = z[~np.isnan(z)]
                gl = (np.median(z) - int(p)) * 100 if len(z) else None
            notes.append((round(t, 2), int(p), (np.median(x) - int(p)) * 100 if len(x) > 3 else None, gl, ph, (b - a), x))
        t += d
sung = [n for n in notes if n[2] is not None]
dev = np.array([n[2] for n in sung])
print(f'{wav.split("/")[-1]}: {len(sung)} notes; within 10 cents {np.sum(np.abs(dev) <= 10)}, within 25 {np.sum(np.abs(dev) <= 25)}, over 50 {np.sum(np.abs(dev) > 50)}; median {np.median(dev):+.0f}, worst {dev[np.argmax(np.abs(dev))]:+.0f}')
for n in sung:
    if abs(n[2]) > 25:
        print(f'   {n[0]:6.2f}s midi {n[1]} {n[4][:18]:18s} sung {n[2]:+5.0f} cents' + (f', line given {n[3]:+5.0f}' if n[3] is not None else ''))
last = sung[-1]
print(f'   last note {last[0]}s midi {last[1]}: sung {last[2]:+.0f} cents' + (f', line given {last[3]:+.0f}' if last[3] is not None else '') + '; through it (cents):', ' '.join(f'{(v - last[1]) * 100:+.0f}' for v in last[6][::10]))
