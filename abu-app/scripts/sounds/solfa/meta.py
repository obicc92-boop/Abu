"""Builds SoulX-Singer target metadata from notes: [(phoneme or '<SP>', seconds, midi, type)], 50 frames a second."""
import json

def f0_track(notes):
    out = []
    t = 0.0
    for ph, dur, midi, _ in notes:
        a, b = round(t * 50), round((t + dur) * 50)
        hz = 440 * 2 ** ((midi - 69) / 12) if midi and ph != '<SP>' else 0.0
        out += [hz] * (b - a)
        t += dur
    return out

def segment(notes, start_ms, index, language='English'):
    dur = sum(n[1] for n in notes)
    return {
        'index': index,
        'language': language,
        'time': [start_ms, start_ms + int(round(dur * 1000))],
        'duration': ' '.join(f'{n[1]:.3f}' for n in notes),
        'text': ' '.join('<SP>' if n[0] == '<SP>' else n[0].replace('en_', '').split('-')[0].lower() for n in notes),
        'phoneme': ' '.join(n[0] for n in notes),
        'note_pitch': ' '.join(str(n[2] if n[0] != '<SP>' else 0) for n in notes),
        'note_type': ' '.join(str(n[3]) for n in notes),
        'f0': ' '.join(f'{x:.1f}' for x in f0_track(notes)),
    }

def write(path, segments):
    json.dump(segments, open(path, 'w'), indent=1)
