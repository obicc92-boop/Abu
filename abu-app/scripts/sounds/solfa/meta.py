"""Builds SoulX-Singer target metadata from notes: [(phoneme or '<SP>', seconds, midi, type)], 50 frames a second."""
import json
import math

def f0_track(notes):
    out = []
    t = 0.0
    for ph, dur, midi, _ in notes:
        a, b = round(t * 50), round((t + dur) * 50)
        hz = 440 * 2 ** ((midi - 69) / 12) if midi and ph != '<SP>' else 0.0
        out += [hz] * (b - a)
        t += dur
    return out

def vibrato_track(notes, rate=5.5, cents=80.0, start=0.25, fade=0.35):
    """As f0_track, with a singer's vibrato on each note (from `start` s into it, growing over `fade` s): for the
    model's "melody" control, which sings the line it's given (the sopranos' G5, which it otherwise sings an octave
    low). `cents` is the line's swing either way; the model sings about half of it (80 drawn, about 45 sung)."""
    out = []
    t = 0.0
    for ph, dur, midi, _ in notes:
        a, b = round(t * 50), round((t + dur) * 50)
        for k in range(a, b):
            if ph == '<SP>' or not midi:
                out.append(0.0)
                continue
            u = k / 50 - t
            depth = cents * min(1.0, max(0.0, (u - start) / fade))
            c = depth * math.sin(2 * math.pi * rate * (u - start)) if u > start else 0.0
            out.append(440 * 2 ** ((midi - 69 + c / 100) / 12))
        t += dur
    return out


def segment(notes, start_ms, index, language='English', vibrato=False):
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
        'f0': ' '.join(f'{x:.1f}' for x in (vibrato_track(notes) if vibrato else f0_track(notes))),
    }

def write(path, segments):
    json.dump(segments, open(path, 'w'), indent=1)
