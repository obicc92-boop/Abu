"""Hymns from the Open Hymnal Project (https://openhymnal.org, Brian J. Dumont's ABC Plus files, each public domain
in its words, tune, setting and translation as its file says) into MusicXML for the library (the owner, 5 December
2026: "Can you continue adding free copyright songs"). OpenHymnal2026.11-abc.zip and its MIDI (-midi.zip).

    python3 scripts/openhymnal.py <abc folder> <midi folder> <out folder> [name…]

writes <out>/<name>.mxl (soprano, alto, tenor and bass, the verses printed under the tune as its lyrics, numbered,
and the verses printed after it as text in <out>/<name>.verses.json) and <out>/summary.json, and checks every voice
against the hymn's own MIDI: the same pitches at the same beats.

What it reads (the files use little else; anything else stops it): the header (T, C, M, L, K, Q, V), voices given
as [V: S1V1] lines (S1V1 soprano, S1V2 alto, S2V1 tenor, S2V2 bass), notes with accidentals (^ _ =, held through
the bar as ABC has them), octave marks, lengths, rests, ties, slurs, chords ([EG]: a voice dividing), triplets,
bar lines, decorations (!fermata!…), annotations ("…"), and lyrics (w: lines under the tune, a verse each, a syllable
or `_` (held) or `*` (none) a note; `~` joins two words on one note).
"""
import json, os, re, sys, zipfile
from fractions import Fraction as F

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from midi_notes import read_midi  # noqa: E402

STEP = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
SHARPS = 'FCGDAEB'
KEY_FIFTHS = {'C': 0, 'G': 1, 'D': 2, 'A': 3, 'E': 4, 'B': 5, 'F#': 6, 'C#': 7, 'F': -1, 'Bb': -2, 'Eb': -3, 'Ab': -4, 'Db': -5, 'Gb': -6, 'Cb': -7}
MODES = {'': 0, 'maj': 0, 'major': 0, 'ion': 0, 'm': -3, 'min': -3, 'minor': -3, 'aeo': -3, 'mix': -1, 'dor': -2, 'phr': -4, 'lyd': 1, 'loc': -5}
DIVS = 48
NAMES = {'S1V1': 'Soprano', 'S1V2': 'Alto', 'S2V1': 'Tenor', 'S2V2': 'Bass'}


def key_of(k):
    m = re.match(r'\s*([A-G][#b]?)\s*([A-Za-z]*)', k)
    if not m:
        return 0, 'major'
    fifths = KEY_FIFTHS[m.group(1)] + MODES.get(m.group(2).lower()[:3] if m.group(2) else '', 0)
    return fifths, ('minor' if m.group(2).lower().startswith('m') and not m.group(2).lower().startswith('mix') else 'major')


def key_alters(fifths):
    alt = {}
    if fifths > 0:
        for l in SHARPS[:fifths]:
            alt[l] = 1
    elif fifths < 0:
        for l in SHARPS[::-1][:-fifths]:
            alt[l] = -1
    return alt


NOTE = re.compile(r"(\^\^|\^|__|_|=)?([A-Ga-gzx])([,']*)(\d*)(/*)(\d*)")


def length(num, slashes, den, unit):
    n = F(int(num)) if num else F(1)
    if slashes:
        d = F(int(den)) if den else F(2 ** len(slashes))
        n /= d
    return n * unit


def parse_voice(text, unit, fifths):
    """A voice's notes: [{'at','len','midi','step','alter','octave','tie','chord'(extra pitches)}] in quarter notes."""
    out, at = [], F(0)
    keyalt = key_alters(fifths)
    baralt = {}
    tie_next = False
    triplet = 0
    i = 0
    s = re.sub(r'"[^"]*"', ' ', text)
    s = re.sub(r'![^!]*!', ' ', s)
    s = re.sub(r'\[[QKMLP]:[^\]]*\]', ' ', s)
    while i < len(s):
        c = s[i]
        if c in ' \t~.HLMOPSTuv':
            i += 1
            continue
        if c in '|:]' or s.startswith('[|', i) or (c == '[' and i + 1 < len(s) and s[i + 1].isdigit()):
            # A bar line (or an ending's number): accidentals start again.
            baralt = {}
            i += 2 if s.startswith('[|', i) or (c == '[' and i + 1 < len(s) and s[i + 1].isdigit()) else 1
            continue
        if c in '()':
            if c == '(' and i + 1 < len(s) and s[i + 1].isdigit():
                triplet = int(s[i + 1])
                i += 2
                continue
            i += 1
            continue
        if c == '-':
            if out:
                out[-1]['tie'] = True
            tie_next = True
            i += 1
            continue
        if c == '{':
            raise ValueError('grace notes')
        if c == '&':
            raise ValueError('a voice overlay')
        def pitch(m):
            acc, letter, octs, *_ = m.groups()
            up = letter.upper()
            octave = 4 + (1 if letter.islower() else 0) + octs.count("'") - octs.count(',')
            key = (up, octave)
            if acc:
                a = {'^': 1, '^^': 2, '_': -1, '__': -2, '=': 0}[acc]
                baralt[key] = a
            a = baralt.get(key, keyalt.get(up, 0))
            return up, a, octave, 12 * (octave + 1) + STEP[up] + a
        if c == '[':
            j = s.index(']', i)
            inner = s[i + 1:j]
            ms = list(NOTE.finditer(inner))
            pitches = [pitch(m) for m in ms if m.group(2) not in 'zx']
            # The chord's length: after the bracket, else its first note's.
            m2 = re.match(r'(\d*)(/*)(\d*)', s[j + 1:])
            if m2.group(0):
                ln = length(m2.group(1), m2.group(2), m2.group(3), unit)
                i = j + 1 + len(m2.group(0))
            else:
                g = ms[0].groups()
                ln = length(g[3], g[4], g[5], unit)
                i = j + 1
            if triplet:
                ln = ln * 2 / 3
                triplet -= 1
            pitches.sort(key=lambda p: p[3])
            top = pitches[-1]
            out.append({'at': at, 'len': ln, 'step': top[0], 'alter': top[1], 'octave': top[2], 'midi': top[3], 'extra': pitches[:-1], 'tie': False, 'tied_in': tie_next})
            tie_next = False
            at += ln
            continue
        m = NOTE.match(s, i)
        if m and m.group(0):
            g = m.groups()
            ln = length(g[3], g[4], g[5], unit)
            if triplet:
                ln = ln * 2 / 3
                triplet -= 1
            i = m.end()
            # Broken rhythm: > dots the first, < the second.
            if i < len(s) and s[i] in '<>':
                raise ValueError('broken rhythm')
            if g[1] in 'zx':
                at += ln
                tie_next = False
                continue
            up, a, octave, midi = pitch(m)
            out.append({'at': at, 'len': ln, 'step': up, 'alter': a, 'octave': octave, 'midi': midi, 'extra': [], 'tie': False, 'tied_in': tie_next})
            tie_next = False
            at += ln
            continue
        raise ValueError(f'unknown {s[i:i + 12]!r}')
    return out, at


def lyric_tokens(line):
    """A w: line's tokens, one a note: (syllable, syllabic) or ('_', None) held, ('*', None) none; '|' is ignored."""
    line = re.sub(r'\\-', '\u2010', line)
    toks = []
    for word in re.findall(r'[^\s]+', line):
        if word == '|':
            continue
        # Syllables of a word joined by "-" (a lone "-" ends the word before, as hymnals print "ev- er").
        pieces = re.split(r'(-)', word)
        cur = []
        for p in pieces:
            if p == '-':
                cur.append('-')
                continue
            for q in re.findall(r'_|\*|[^_*]+', p):
                cur.append(q)
        syl = []
        k = 0
        while k < len(cur):
            q = cur[k]
            if q in ('_', '*'):
                toks.append((q, None))
            elif q == '-':
                if syl:
                    syl[-1][1] = True
            else:
                entry = [q.replace('~', '\u203f'), False]
                syl.append(entry)
                toks.append(entry)
            k += 1
    out = []
    for t in toks:
        if isinstance(t, list):
            out.append((t[0], t[1]))
        else:
            out.append(t)
    return out


def read_abc(path):
    t = open(path, errors='replace').read()
    head = {}
    for l in t.split('\n'):
        m = re.match(r'^([A-Z]):\s*(.*?)\s*(%.*)?$', l)
        if m and m.group(1) in 'TCMLKQS' and m.group(1) not in head:
            head[m.group(1)] = m.group(2)
        if l.startswith('K:'):
            break
    copyright = ' '.join(re.findall(r'^C:.*$', t, re.M))
    meta = {k: (re.search(rf'^%{k}\s+(.*)$', t, re.M) or [None, ''])[1].strip() for k in ('OHCOMPOSER', 'OHARRANGER', 'OHAUTHOR', 'OHTRANSLATOR', 'OHCATEGORY')}
    unit = F(*map(int, (head.get('L') or '1/8').split('/'))) * 4
    meter = head.get('M', '4/4').replace('C|', '2/2').replace('C', '4/4')
    fifths, mode = key_of(head.get('K', 'C'))
    body = t.split('\nK:', 1)[1].split('\n', 1)[1]
    voices, current = {}, None
    # The w: lines under each of the soprano's lines, by that line.
    by_line = {}
    for l in body.split('\n'):
        l = re.sub(r'%.*$', '', l).rstrip()
        m = re.match(r'^\[V:\s*(\S+?)\]\s*(.*)$', l)
        if m:
            current = m.group(1)
            voices.setdefault(current, []).append(m.group(2))
            continue
        if l.startswith('w:') and current == 'S1V1':
            by_line.setdefault(len(voices['S1V1']) - 1, []).append(l[2:])
            continue
    lyrics = [by_line.get(i, []) for i in range(len(voices.get('S1V1', [])))]
    words_after = [re.sub(r'^W:\s?', '', l) for l in t.split('\n') if l.startswith('W:')]
    return {'head': head, 'copyright': copyright, 'meta': meta, 'unit': unit, 'meter': meter, 'fifths': fifths, 'mode': mode, 'voices': voices, 'lyrics': lyrics, 'words_after': words_after}


def convert(path, out_path):
    h = read_abc(path)
    if set(h['voices']) != set(NAMES):
        raise ValueError(f"voices {sorted(h['voices'])}")
    parts = {}
    for v, name in NAMES.items():
        notes, end = parse_voice(' '.join(h['voices'][v]), h['unit'], h['fifths'])
        parts[v] = (notes, end)
    # Lyrics: each block of w: lines is a line of music's verses (k-th line, verse k); a verse runs on line to line.
    sop_lines = [parse_voice(seg, h['unit'], h['fifths'])[0] for seg in h['voices']['S1V1']]
    verses = max((len(b) for b in h['lyrics']), default=0)
    notes = parts['S1V1'][0]
    for n in notes:
        n['lyrics'] = {}
    k = 0
    for li, seg_notes in enumerate(sop_lines):
        block = h['lyrics'][li] if li < len(h['lyrics']) else []
        line_notes = notes[k:k + len(seg_notes)]
        k += len(seg_notes)
        for vi, wline in enumerate(block):
            toks = lyric_tokens(re.sub(r'^\s*\d+\.\s*~?', '', wline) if vi >= 0 else wline)
            # Each note takes a token, the second note of a tie too (this hymnal writes a `_` for it: of 252 verse lines
            # with a tie, 249 have a token for it), but never a new syllable: it holds the one before.
            ti = 0
            for n in line_notes:
                if ti >= len(toks):
                    break
                tok, cont = toks[ti]
                ti += 1
                if tok in ('_', '*') or n['tied_in']:
                    continue
                n['lyrics'][vi + 1] = (tok, cont)
    # Syllabic: begin/middle/end/single from whether the syllable before ran on.
    for vi in range(1, verses + 1):
        prev_cont = False
        for n in notes:
            if vi not in n['lyrics']:
                continue
            tok, cont = n['lyrics'][vi]
            syl = ('middle' if cont else 'end') if prev_cont else ('begin' if cont else 'single')
            n['lyrics'][vi] = (tok, syl)
            prev_cont = cont
    return h, parts, verses


def to_xml(h, parts, title):
    beats, beat_type = map(int, h['meter'].split('/'))
    bar = F(4 * beats, beat_type)
    total = max(e for _, e in parts.values())
    # A pickup: the first notes before the first bar line, if the soprano's first bar is short.
    first_bar = h['voices']['S1V1'][0].split('|')[0]
    pick_notes, pick = parse_voice(first_bar, h['unit'], h['fifths'])
    pickup = pick if 0 < pick < bar else F(0)
    starts = [F(0)] + ([pickup] if pickup else [])
    at = pickup if pickup else bar
    while at < total:
        if pickup:
            starts_at = at
        starts.append(at)
        at += bar
    bounds = sorted(set(starts))
    measures = [(bounds[i], (bounds[i + 1] if i + 1 < len(bounds) else total)) for i in range(len(bounds)) if (bounds[i + 1] if i + 1 < len(bounds) else total) > bounds[i]]
    xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<score-partwise version="3.1">', f'<work><work-title>{esc(title)}</work-title></work>',
           '<identification><rights>Open Hymnal Project (openhymnal.org): public domain</rights></identification>', '<part-list>']
    for v, name in NAMES.items():
        xml.append(f'<score-part id="{v}"><part-name>{name}</part-name><part-abbreviation>{name[0]}.</part-abbreviation></score-part>')
    xml.append('</part-list>')
    for v, name in NAMES.items():
        notes = parts[v][0]
        clef = {'S1V1': ('G', 2, 0), 'S1V2': ('G', 2, 0), 'S2V1': ('F', 4, 0), 'S2V2': ('F', 4, 0)}[v]
        xml.append(f'<part id="{v}">')
        k = 0
        for mi, (a, b) in enumerate(measures):
            implicit = ' implicit="yes"' if mi == 0 and pickup else ''
            xml.append(f'<measure number="{mi + (0 if pickup else 1)}"{implicit}>')
            if mi == 0:
                xml.append(f'<attributes><divisions>{DIVS}</divisions><key><fifths>{h["fifths"]}</fifths><mode>{h["mode"]}</mode></key>'
                           f'<time><beats>{beats}</beats><beat-type>{beat_type}</beat-type></time><clef><sign>{clef[0]}</sign><line>{clef[1]}</line></clef></attributes>')
            pos = a
            pending = []
            while pos < b:
                if pending:
                    n, plen, tie_in = pending.pop()
                elif k < len(notes) and notes[k]['at'] < b:
                    n = notes[k]
                    if n['at'] > pos:
                        xml.append(rest(n['at'] - pos))
                        pos = n['at']
                        continue
                    k += 1
                    plen, tie_in = n['len'], bool(n.get('tied_in'))
                else:
                    xml.append(rest(b - pos))
                    pos = b
                    break
                here = min(plen, b - pos)
                more = plen - here
                for pk, pl in enumerate(split_len(here)):
                    last = pk == len(split_len(here)) - 1
                    xml.append(note(n, pl, tie_in or pk > 0, (not last) or more > 0 or n['tie'], n.get('lyrics', {}) if not (tie_in or pk > 0) else {}))
                pos += here
                if more > 0:
                    pending.append((n, more, True))
            xml.append('</measure>')
        xml.append('</part>')
    xml.append('</score-partwise>')
    return '\n'.join(xml)


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


TYPES = {F(8): ('breve', 0), F(6): ('whole', 1), F(4): ('whole', 0), F(3): ('half', 1), F(2): ('half', 0), F(3, 2): ('quarter', 1), F(1): ('quarter', 0),
         F(3, 4): ('eighth', 1), F(1, 2): ('eighth', 0), F(3, 8): ('16th', 1), F(1, 4): ('16th', 0), F(1, 8): ('32nd', 0)}


def split_len(d):
    out = []
    while d > 0:
        for v in sorted(TYPES, reverse=True):
            if v <= d:
                out.append(v)
                d -= v
                break
        else:
            out.append(d)
            break
    return out


def rest(d):
    out = ''
    for p in split_len(d):
        t = TYPES.get(p)
        typ = f'<type>{t[0]}</type>' + '<dot/>' * t[1] if t else ''
        out += f'<note><rest/><duration>{int(p * DIVS)}</duration><voice>1</voice>{typ}</note>'
    return out


def note(n, d, tie_in, tie_out, lyrics):
    t = TYPES.get(d)
    typ = f'<type>{t[0]}</type>' + '<dot/>' * t[1] if t else ''
    ties = ('<tie type="stop"/>' if tie_in else '') + ('<tie type="start"/>' if tie_out else '')
    tied = ('<tied type="stop"/>' if tie_in else '') + ('<tied type="start"/>' if tie_out else '')
    nots = f'<notations>{tied}</notations>' if tied else ''
    alter = f'<alter>{n["alter"]}</alter>' if n['alter'] else ''
    ly = ''.join(f'<lyric number="{v}"><syllabic>{syl}</syllabic><text>{esc(tok)}</text></lyric>' for v, (tok, syl) in sorted(lyrics.items()))
    out = f'<note><pitch><step>{n["step"]}</step>{alter}<octave>{n["octave"]}</octave></pitch><duration>{int(d * DIVS)}</duration>{ties}<voice>1</voice>{typ}{nots}{ly}</note>'
    for st, al, oc, _ in n.get('extra', []):
        a2 = f'<alter>{al}</alter>' if al else ''
        out += f'<note><chord/><pitch><step>{st}</step>{a2}<octave>{oc}</octave></pitch><duration>{int(d * DIVS)}</duration>{ties}<voice>1</voice>{typ}{nots}</note>'
    return out


def check_midi(parts, midi_path):
    """Each voice against the hymn's MIDI, at the offset most notes share: the share with the same pitch at the same beat."""
    from collections import Counter
    tracks = [t for _, t in read_midi(midi_path) if t]
    res = {}
    for v, (notes, _) in parts.items():
        mine = [(float(n['at']), n['midi']) for n in notes if not n.get('tied_in')]
        best = 0.0
        for t in tracks:
            st = set((round(s, 3), p) for s, d, p in t)
            by = {}
            for s, d, p in t:
                by.setdefault(p, []).append(s)
            for off, _ in Counter(round(s2 - s1, 3) for s1, p in mine[:40] for s2 in by.get(p, [])).most_common(3):
                share = sum(1 for s1, p in mine if (round(s1 + off, 3), p) in st) / max(1, len(mine))
                best = max(best, share)
        res[v] = round(best, 4)
    return res


if __name__ == '__main__':
    abc_dir, midi_dir, out = sys.argv[1:4]
    only = set(sys.argv[4:])
    os.makedirs(out, exist_ok=True)
    summary = {}
    files = sorted(f for f in os.listdir(abc_dir) if f.endswith('.abc'))
    for f in files:
        name = f[:-4]
        if only and name not in only:
            continue
        try:
            h, parts, verses = convert(os.path.join(abc_dir, f), None)
            title = h['head'].get('T', name)
            xml = to_xml(h, parts, title)
        except Exception as e:  # noqa: BLE001
            summary[name] = {'failed': str(e)[:80]}
            continue
        mid = next((os.path.join(midi_dir, m) for m in os.listdir(midi_dir) if m.rsplit('.', 1)[0] == name), None)
        midi = check_midi(parts, mid) if mid else {}
        sop = parts['S1V1'][0]
        lyr = {v: sum(1 for n in sop if v in n.get('lyrics', {})) for v in range(1, verses + 1)}
        with zipfile.ZipFile(os.path.join(out, name + '.mxl'), 'w', zipfile.ZIP_DEFLATED) as z:
            z.writestr('META-INF/container.xml', '<?xml version="1.0" encoding="UTF-8"?><container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>')
            z.writestr('score.xml', xml)
        json.dump(h['words_after'], open(os.path.join(out, name + '.verses.json'), 'w'), indent=1)
        summary[name] = {'title': title, 'copyright': h['copyright'], 'meta': h['meta'], 'meter': h['meter'], 'verses': verses, 'syllables': lyr,
                         'notes': len([n for n in sop if not n.get('tied_in')]), 'midi': midi}
    json.dump(summary, open(os.path.join(out, 'summary.json'), 'w'), indent=1, default=str)
    ok = [k for k, v in summary.items() if 'midi' in v and v['midi'] and min(v['midi'].values()) >= 0.999]
    print(len(summary), 'hymns;', sum(1 for v in summary.values() if 'failed' in v), 'not read;', len(ok), 'every voice as its MIDI')
