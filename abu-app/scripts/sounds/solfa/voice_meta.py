"""A voice for SoulX-Singer to copy, from a VocalSet singer's "Row, Row, Row Your Boat" (any technique; all were sung in
C): cuts it after "…down the stream" and says when each word starts and at what pitch, as solfa/women_voice.json does.
   python3 voice_meta.py <excerpt.wav> <out.wav> <out.json> <index> [shift]
`shift`: semitones from the women's octave the singer sang it in (-12 for most of VocalSet's men).
Each word is found by lining the sung pitch up with the tune (row row row your boat, gent-ly down the stream: C C C D E,
E D E F G), the three "row"s parted where the sound dips between them. Prints each word's time and the pitch it was
sung at, to check by eye."""
import json
import sys

import librosa
import numpy as np
import soundfile as sf

from meta import f0_track  # noqa: F401  (the same 50 frames a second)

FPS = 50
WORDS = [  # (phoneme, midi, note_type) as women_voice.json writes them
    ('en_R-OW1', 60, 2), ('en_R-OW1', 60, 2), ('en_R-OW1', 60, 2), ('en_Y-UH1-R', 62, 2), ('en_B-OW1-T', 64, 2),
    ('<SP>', 0, 1),
    ('en_JH-EH1-N-T-L-IY0', 64, 2), ('en_JH-EH1-N-T-L-IY0', 62, 3), ('en_D-AW1-N', 64, 2), ('en_DH-AH0', 65, 2), ('en_S-T-R-IY1-M', 67, 2),
]


def align(midi, voiced, shift=0):
    """Frames to states: 0 lead silence, 1..11 the words (6 the breath), 12 after. Each word at least 4 frames."""
    n = len(midi)
    states = [('<SP>', 0)] + [(w[0], w[1] + shift if w[1] else 0) for w in WORDS] + [('<SP>', 0)]
    S = len(states)
    INF = 1e9

    def cost(i, s):
        ph, m = states[s]
        if ph == '<SP>':
            return 0.0 if not voiced[i] else 3.0
        if not voiced[i]:
            return 0.7
        # A wide vibrato reads up to a semitone off its note: only what's past half a semitone counts.
        return min(max(abs(midi[i] - m) - 0.5, 0.0), 3.0)

    MIN = 4
    D = np.full((n + 1, S), INF)
    back = np.zeros((n + 1, S), dtype=int)  # 1: came from the state before
    D[0, 0] = 0
    # Lengths: track run length to enforce a minimum, approximately, by charging a state entered for MIN frames at once.
    for i in range(n):
        for s in range(S):
            if D[i, s] >= INF:
                continue
            # stay
            c = D[i, s] + cost(i, s)
            if c < D[i + 1, s]:
                D[i + 1, s], back[i + 1, s] = c, 0
            # move on to s+1 (the breath, state 6, may be skipped)
            for t in (s + 1, s + 2) if s == 5 else (s + 1,):
                if t >= S or i + MIN > n:
                    continue
                cc = D[i, s] + sum(cost(i + k, t) for k in range(MIN))
                if cc < D[i + MIN, t]:
                    D[i + MIN, t] = cc
                    back[i + MIN, t] = -(t - s) * 1000 - MIN  # a jump: from state t-(…) MIN frames back
    # Walk back.
    path = np.zeros(n, dtype=int)
    i, s = n, S - 1
    while i > 0:
        b = back[i, s]
        if b == 0:
            path[i - 1] = s
            i -= 1
        else:
            jump, length = (-b) // 1000, (-b) % 1000
            path[i - length:i] = s
            i -= length
            s -= jump
    return path


def main(src, out_wav, out_json, index, shift='0'):
    shift = int(shift)
    x, sr = librosa.load(src, sr=44100, mono=True)
    hop = sr // FPS
    f0, voiced, _ = librosa.pyin(x, fmin=180 * 2 ** (shift / 12), fmax=1000 * 2 ** (shift / 12), sr=sr, frame_length=4096, hop_length=hop)
    midi = librosa.hz_to_midi(np.where(voiced, f0, np.nan))
    # Octave slips read as the note an octave off: fold to within a fifth of the tune (C4–G4, or as shifted).
    midi = np.where(midi > 70 + shift, midi - 12, midi)
    smooth = np.array([np.nanmedian(midi[max(0, i - 6):i + 7]) if voiced[i] else np.nan for i in range(len(midi))])
    # Where "merrily" (high C) starts: the cut. Everything before it is aligned.
    after3 = np.arange(len(smooth)) > 3 * FPS
    raw = np.nan_to_num(librosa.hz_to_midi(np.where(voiced, f0, np.nan)))
    hi = np.where(after3 & (raw > 70.5 + shift))[0]
    hi = [i for i in hi if np.sum(raw[i:i + 8] > 70.5 + shift) >= 6]
    end = hi[0] if hi else len(smooth)
    path = align(np.nan_to_num(smooth[:end], nan=0.0), voiced[:end], shift)
    # The three "row"s (states 1..3) are on one note: part them where the sound dips.
    rms = librosa.feature.rms(y=x, frame_length=hop * 2, hop_length=hop)[0][:end]
    rows = np.where((path >= 1) & (path <= 3))[0]
    a, b = rows[0], rows[-1] + 1
    seg = rms[a:b]
    span = b - a
    best = None
    for c1 in range(int(span * 0.2), int(span * 0.5)):
        for c2 in range(c1 + int(span * 0.2), int(span * 0.85)):
            v = seg[c1] + seg[c2]
            if best is None or v < best[0]:
                best = (v, c1, c2)
    _, c1, c2 = best
    path[a:a + c1], path[a + c1:a + c2], path[a + c2:b] = 1, 2, 3
    # Durations, and the cut: the words, then the silence after "stream" (at most 0.5 s).
    states = [('<SP>', 0, 1)] + WORDS + [('<SP>', 0, 1)]
    durs = [int(np.sum(path == s)) for s in range(len(states))]
    durs[-1] = min(durs[-1], FPS // 2)
    total = sum(durs)
    keep = [(states[s], durs[s]) for s in range(len(states)) if durs[s] > 0]
    y = x[: total * hop]
    sf.write(out_wav, y, sr, subtype='PCM_16')
    f0s = np.where(voiced[:total], f0[:total], 0.0)
    seg = {
        'index': index,
        'language': 'English',
        'time': [0, int(round(total * 1000 / FPS))],
        'duration': ' '.join(f'{d / FPS:.3f}' for _, d in keep),
        'text': ' '.join(st[0] for st, _ in keep),
        'phoneme': ' '.join(st[0] for st, _ in keep),
        'note_pitch': ' '.join(str(st[1] + shift if st[1] else 0) for st, _ in keep),
        'note_type': ' '.join(str(st[2]) for st, _ in keep),
        'f0': ' '.join(f'{v:.1f}' for v in np.nan_to_num(f0s)),
    }
    json.dump([seg], open(out_json, 'w'), indent=1)
    t = 0
    for (st, d) in keep:
        sung = np.nanmedian(midi[t:t + d]) if st[0] != '<SP>' and np.any(~np.isnan(midi[t:t + d])) else float('nan')
        print(f'{t / FPS:5.2f}s {d / FPS:4.2f}s {st[0]:22s} {st[1] + shift if st[1] else 0:3d}  sung {sung:5.1f}')
        t += d
    print(f'{out_wav}: {total / FPS:.2f} s')


if __name__ == '__main__':
    main(*sys.argv[1:6])
