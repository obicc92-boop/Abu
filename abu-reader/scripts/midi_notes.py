"""A Standard MIDI File's notes, track by track: (track name, [(start in quarter notes, length, MIDI pitch)]).
For checking a conversion against the MIDI its edition's own typesetting made (scripts/mutopia-messiah.py)."""
import struct


def _varlen(b, i):
    v = 0
    while True:
        c = b[i]; i += 1
        v = (v << 7) | (c & 0x7F)
        if not c & 0x80:
            return v, i


def read_midi(path):
    b = open(path, 'rb').read()
    assert b[:4] == b'MThd'
    _, ntracks, tpq = struct.unpack('>HHH', b[8:14])
    i = 14
    tracks = []
    for _ in range(ntracks):
        assert b[i:i + 4] == b'MTrk'
        n = struct.unpack('>I', b[i + 4:i + 8])[0]
        j, end = i + 8, i + 8 + n
        t, status, name, on, notes = 0, 0, '', {}, []
        while j < end:
            dt, j = _varlen(b, j)
            t += dt
            c = b[j]
            if c == 0xFF:
                kind = b[j + 1]
                ln, k = _varlen(b, j + 2)
                if kind == 0x03 and not name:
                    name = b[k:k + ln].decode('latin-1')
                j = k + ln
                continue
            if c in (0xF0, 0xF7):
                ln, k = _varlen(b, j + 1)
                j = k + ln
                continue
            if c & 0x80:
                status = c; j += 1
            kind, ch = status & 0xF0, status & 0x0F
            if kind in (0xC0, 0xD0):
                d = (b[j],); j += 1
            else:
                d = (b[j], b[j + 1]); j += 2
            if kind == 0x90 and d[1] > 0:
                on.setdefault((ch, d[0]), []).append(t)
            elif kind == 0x80 or (kind == 0x90 and d[1] == 0):
                starts = on.get((ch, d[0]))
                if starts:
                    s = starts.pop(0)
                    notes.append((s / tpq, (t - s) / tpq, d[0]))
        tracks.append((name, sorted(notes)))
        i = end
    return tracks
