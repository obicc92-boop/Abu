"""The sung sol-fa names' scores for SoulX-Singer: every name at one pitch, each held 1.3 s with a rest after, eight to a
segment. python3 syllables.py women|men MIDI... -> targets/<voice>-<midi>.json and jobs-<name>.json"""
import json, sys, os
from meta import segment

# The names as sung in tonic sol-fa (Curwen's): doh ray me fah soh lah te; sharps in "ee", flats in "aw".
NAMES = [('d', 'en_D-OW1'), ('r', 'en_R-EY1'), ('m', 'en_M-IY1'), ('f', 'en_F-AA1'), ('s', 'en_S-OW1'), ('l', 'en_L-AA1'), ('t', 'en_T-IY1'), ('de', 'en_D-IY1'),
         ('re', 'en_R-IY1'), ('fe', 'en_F-IY1'), ('se', 'en_S-IY1'), ('le', 'en_L-IY1'), ('ra', 'en_R-AO1'), ('ma', 'en_M-AO1'), ('lo', 'en_L-AO1'), ('ta', 'en_T-AO1')]
LEAD, NOTE, REST = 0.4, 1.3, 0.45
HERE = os.path.dirname(os.path.abspath(__file__))

def target(voice, midi):
    segs, start = [], 0
    for half in (NAMES[:8], NAMES[8:]):
        notes = [('<SP>', LEAD, 0, 1)]
        for _, ph in half:
            notes += [(ph, NOTE, midi, 2), ('<SP>', REST, 0, 1)]
        seg = segment(notes, start, f'{voice}-{midi}-{len(segs)}')
        segs.append(seg)
        start = seg['time'][1]
    path = f'{HERE}/targets/{voice}-{midi}.json'
    os.makedirs(f'{HERE}/targets', exist_ok=True)
    json.dump(segs, open(path, 'w'), indent=1)
    return path

if __name__ == '__main__':
    voice, pitches = sys.argv[1], [int(x) for x in sys.argv[2:]]
    jobs = [{'prompt_wav': f'{HERE}/{voice}_voice.wav', 'prompt_meta': f'{HERE}/{voice}_voice.json', 'target_meta': target(voice, m), 'out': f'{HERE}/out/{voice}-{m}.wav'} for m in pitches]
    print(json.dumps(jobs))
