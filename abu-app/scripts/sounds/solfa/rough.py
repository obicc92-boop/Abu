"""How clean each built sol-fa name sounds where a long note holds it (its loop): the share of its sound, from half its
note to 4 kHz, that is in its note's harmonics (each within 3% or 12 Hz, so the steady vibrato counts as the note). A
rough voice, or one whose pitch is unclear, has more between them. Run after solfa.mjs:
   python3 rough.py <abu-app/public/sounds> [--under 90]
prints each voice and note's least clean name and every name under the line (%). On 4 December 2026 one name was far
under, the basses' B flat 3 "se" at 63% (its pitch reading between the note and 2.5 semitones above), and was sung
again (scripts/sounds/README.md); then 494 of 496 were 90% or more, the least clean the tenors' F sharp 4 "te" at 86%
and the sopranos' A4 "le" at 89%. The women's and men's names of before were 91 to 100%."""
import collections
import json
import os
import sys

import librosa
import numpy as np

SR = 24000
# The AAC decoder's priming at 24 kHz (2112 samples), as the app allows for with click-aac-24000.m4a.
DELAY = 2112 / SR


def clean_share(y, n):
    hz = librosa.midi_to_hz(n['midi'])
    a = int((n['at'] + n['loopStart'] + DELAY) * SR)
    b = int((n['at'] + n['loopEnd'] + DELAY) * SR)
    sp = np.abs(np.fft.rfft(y[a:b] * np.hanning(b - a), 1 << 16)) ** 2
    fr = np.fft.rfftfreq(1 << 16, 1 / SR)
    band = (fr > hz * 0.5) & (fr < 4000)
    near = np.zeros_like(band)
    for k in range(1, int(4000 / hz) + 1):
        w = max(0.03 * k * hz, 12.0)
        near |= (fr > k * hz - w) & (fr < k * hz + w)
    return sp[band & near].sum() / sp[band].sum()


def main():
    sounds = sys.argv[1]
    under = float(sys.argv[sys.argv.index('--under') + 1]) / 100 if '--under' in sys.argv else 0.9
    notes = json.load(open(os.path.join(sounds, 'solfa', 'names.json')))['notes']
    files = collections.defaultdict(list)
    for n in notes:
        files[n['file']].append(n)
    rough = 0
    for f, ns in files.items():
        y = librosa.load(os.path.join(sounds, f), sr=SR)[0]
        res = [(n['syllable'], clean_share(y, n)) for n in ns]
        worst = min(res, key=lambda t: t[1])
        bad = [f'{s} {q:.0%}' for s, q in res if q < under]
        rough += len(bad)
        print(f"{ns[0]['voice']} {ns[0]['midi']}: least clean {worst[0]} {worst[1]:.0%}" + (f'; under {under:.0%}: {", ".join(bad)}' if bad else ''))
    print(f'{rough} of {len(notes)} names under {under:.0%}')


if __name__ == '__main__':
    main()
