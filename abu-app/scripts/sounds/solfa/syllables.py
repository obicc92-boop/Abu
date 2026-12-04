"""The sung sol-fa names' scores for SoulX-Singer: every name at one pitch, each held 1.3 s with a rest after, eight to a
segment. Run from the model's folder (Music app/tools/soulx-singer), where the voices it copies are (voices/):
   python3 <repo>/abu-app/scripts/sounds/solfa/syllables.py <dir> soprano|alto|tenor|bass|women|men MIDI[m]...
writes <dir>/targets/<voice>-<midi>.json and <dir>/jobs-<voice>.json, the jobs for render.py (every path absolute, as
render.py works from the model's code folder), each rendering to <dir>/<voice>-<midi>.wav."""
import json
import os
import sys

from meta import segment

# The names as sung in tonic sol-fa (Curwen's): doh ray me fah soh lah te; sharps in "ee", flats in "aw".
NAMES = [('d', 'en_D-OW1'), ('r', 'en_R-EY1'), ('m', 'en_M-IY1'), ('f', 'en_F-AA1'), ('s', 'en_S-OW1'), ('l', 'en_L-AA1'), ('t', 'en_T-IY1'), ('de', 'en_D-IY1'),
         ('re', 'en_R-IY1'), ('fe', 'en_F-IY1'), ('se', 'en_S-IY1'), ('le', 'en_L-IY1'), ('ra', 'en_R-AO1'), ('ma', 'en_M-AO1'), ('lo', 'en_L-AO1'), ('ta', 'en_T-AO1')]
LEAD, NOTE, REST = 0.4, 1.3, 0.45
HERE = os.path.dirname(os.path.abspath(__file__))


def target(out, voice, midi, melody=False):
    segs, start = [], 0
    for half in (NAMES[:8], NAMES[8:]):
        notes = [('<SP>', LEAD, 0, 1)]
        for _, ph in half:
            notes += [(ph, NOTE, midi, 2), ('<SP>', REST, 0, 1)]
        seg = segment(notes, start, f'{voice}-{midi}-{len(segs)}', vibrato=melody)
        segs.append(seg)
        start = seg['time'][1]
    path = os.path.join(out, 'targets', f'{voice}-{midi}.json')
    json.dump(segs, open(path, 'w'), indent=1)
    return path


if __name__ == '__main__':
    # A pitch written with an m after it ("79m") is sung to a line drawn with vibrato (the model's "melody" control):
    # left to itself, the model sings the sopranos' G5 an octave low, whoever's voice it copies (4 December 2026).
    out, voice = os.path.abspath(sys.argv[1]), sys.argv[2]
    pitches = [(int(x.rstrip('m')), x.endswith('m')) for x in sys.argv[3:]]
    assert voice in ('soprano', 'alto', 'tenor', 'bass', 'women', 'men') and pitches, 'syllables.py <dir> soprano|alto|tenor|bass|women|men MIDI[m]...'
    prompt = os.path.abspath(os.path.join('voices', f'{voice}_voice.wav'))
    assert os.path.exists(prompt), f'No {prompt}: run this from the model\'s folder (tools/soulx-singer)'
    os.makedirs(os.path.join(out, 'targets'), exist_ok=True)
    jobs = [{'prompt_wav': prompt, 'prompt_meta': os.path.join(HERE, f'{voice}_voice.json'), 'target_meta': target(out, voice, m, melody), 'out': os.path.join(out, f'{voice}-{m}.wav'), **({'control': 'melody'} if melody else {})} for m, melody in pitches]
    path = os.path.join(out, f'jobs-{voice}.json')
    json.dump(jobs, open(path, 'w'), indent=1)
    print(f'{path}: {len(jobs)} pitches, about {len(jobs) * 8} minutes to sing')
