"""Handel's Messiah choruses from the Mutopia Project's LilyPond edition into MusicXML, for the library (the owner,
5 December 2026, "Yes go ahead", to the choruses PDMX lacks: And the Glory of the Lord, Glory to God, Lift Up Your
Heads…). The edition: Nicolas Sceaux, from Chrysander's Handel Society score (Leipzig, 1902), Creative Commons
Attribution 3.0 (credit needed), https://www.mutopiaproject.org (piece 1732): Messiah-lys.zip, a folder a movement
(vcanto.ily, valto.ily, vtenore.ily, vbasso.ily, lyrics1-4.ily, violino1.ily, violino2.ily, viola.ily, bassi.ily,
global.ily), and Messiah-mids.zip, the MIDI its typesetting made.

    python3 scripts/mutopia-messiah.py <Messiah-lys folder> <mids folder> <out folder> [FOLDER…]

writes <out>/<FOLDER>.mxl (the four voices with their words, and the strings) for each chorus, and checks every
voice's notes against the edition's MIDI (the movement's MIDI found by its notes): the same pitches at the same
beats, or it says where they part.

What it reads (all the voices use; anything else stops it): notes in absolute pitch with Italian names (do re mi fa
sol la si, "d" sharp, "b" flat: dod, sib), durations (and \\breve, dots), rests (r, R…*n, R…*n/m), ties, slurs,
beams, \\melisma…\\melismaEnd, a few divided notes (<< { upper } \\new Voice { lower } >>: the upper is sung, as the
words follow it), grace notes (left out, as LilyPond gives them no syllable), and signs that change no note (\\p,
\\trill, \\fermata…). The words as LilyPond sets them under the notes (\\lyricsto): a syllable a note, none under a tie's
second note or inside a melisma (a slur, a beam, or \\melisma: the edition writes beams by hand, so a beam is a
melisma); "--" joins syllables, "__" holds one, "ry and" sung on one note is kept as one ("ry‿and").
"""
import json, os, re, sys, zipfile
from fractions import Fraction as F

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from midi_notes import read_midi  # noqa: E402

STEPS = {'do': ('C', 0), 're': ('D', 2), 'mi': ('E', 4), 'fa': ('F', 5), 'sol': ('G', 7), 'la': ('A', 9), 'si': ('B', 11)}
NOTE = re.compile(r"(do|re|mi|fa|sol|la|si)(dd|d|bb|b)?([',]*)([!?]?)(\d+)?(\.*)(\*\d+(?:/\d+)?)?")
REST = re.compile(r"([rRs])(\d+)?(\.*)(\*\d+(?:/\d+)?)?")
ALTER = {None: 0, 'd': 1, 'dd': 2, 'b': -1, 'bb': -2}
# Signs on a note that change none of its notes or syllables.
IGNORED = {r'\startHaraKiri', r'\stopHaraKiri', r'\p', r'\pp', r'\f', r'\ff', r'\mf', r'\mp', r'\trill', r'\fermata', r'\fermataMarkup', r'\voiceOne', r'\voiceTwo',
           r'\oneVoice', r'\break', r'\allowPageTurn', r'\unHideNotes', r'\hideNotes', r'\noBreak', r'\pageBreak'}
DIVS = 48  # per quarter note


def strip_comments(s):
    s = re.sub(r'%\{.*?%\}', ' ', s, flags=re.S)
    return re.sub(r'%[^\n]*', ' ', s)


def tokens(s):
    """LilyPond's words: commands (split from the note they follow, "sold'4.\\melisma"), articulations ("-|", "-."), a
    direction before a command ("^\\fermataMarkup": the "^" alone), brackets, and notes and rests (a breve as "0")."""
    s = strip_comments(s).replace('\\breve', '0')
    return re.findall(r'<<|>>|\\\\|\\[A-Za-z]+|#\S+|"[^"]*"|[-^_][|.>^_!+-]|[-^_](?=[\\"])|[{}\[\]()~|<>]|[A-Za-z0-9\',.!?*/]+', s)


def length(d, dots, mult):
    base = F(8) if d == '0' else F(4, int(d))
    v, add = base, base
    for _ in dots:
        add /= 2
        v += add
    if mult:
        a, _, b = mult[1:].partition('/')
        v *= F(int(a), int(b or 1))
    return v


def parse_voice(text, keep_all=False):
    """A part's notes: [{'at', 'len', 'midi', 'step', 'alter', 'octave', 'syl' (takes a syllable), 'tie'}], rests as
    gaps, and where it ends. A note with no length takes the last one written, multiplier and all ("dod''4*1/2 si'":
    the si' is half a beat too, as LilyPond reads it). Divided notes (<< { … } \\\\ { … } >>, or \\new Voice): each
    voice from the same beat, time going on by the longer, the default length carrying on from the last written; a
    voice part sings the first (its words follow it), an instrument (keep_all) plays them all. Raises on anything it
    doesn't know."""
    st = {'at': F(0), 'dur': ('4', '', None), 'slur': False, 'beam': False, 'melisma': False, 'tie_next': False, 'grace_slur': False}
    out = []
    parse_tokens(tokens(text), st, out, keep_all)
    return out, st['at']


def block_end(toks, j):
    """The index of the "}" closing the "{" at j."""
    d = 0
    for k in range(j, len(toks)):
        if toks[k] == '{':
            d += 1
        elif toks[k] == '}':
            d -= 1
            if d == 0:
                return k
    raise ValueError('unclosed {')


def parse_tokens(toks, st, out, keep_all):
    i = 0
    while i < len(toks):
        t = toks[i]
        if t == r'\grace':
            # The grace note and its marks: no time, no syllable; a slur it starts ends on the note after, harmlessly.
            i += 1
            while i < len(toks) and toks[i] in ('(', '[', '~'):
                i += 1
            assert NOTE.fullmatch(toks[i]), f'grace: {toks[i]}'
            i += 1
            while i < len(toks) and toks[i] in ('(', '['):
                st['grace_slur'] = st['grace_slur'] or toks[i] == '('
                i += 1
            continue
        if t == '<':
            k = toks.index('>', i)
            ms = [NOTE.fullmatch(x) for x in toks[i + 1:k] if not x.startswith(('\\', '-', '^', '_'))]
            assert ms and all(ms), f'chord: {toks[i:k + 1]}'
            dur = toks[k + 1] if k + 1 < len(toks) and re.fullmatch(r'\d+\.*(\*\d+(?:/\d+)?)?', toks[k + 1]) else None
            if dur:
                dm = re.fullmatch(r'(\d+)(\.*)(\*\d+(?:/\d+)?)?', dur)
                st['dur'] = (dm.group(1), dm.group(2), dm.group(3))
            pitches = []
            for m in ms:
                step, alter, marks = m.group(1), m.group(2), m.group(3)
                letter, semis = STEPS[step]
                octave = 3 + marks.count("'") - marks.count(',')
                pitches.append((letter, ALTER[alter], octave, 12 * (octave + 1) + semis + ALTER[alter]))
            pitches.sort(key=lambda x: x[3])
            top = pitches[-1]
            n = {'at': st['at'], 'step': top[0], 'alter': top[1], 'octave': top[2], 'midi': top[3], 'extra': pitches[:-1],
                 'len': length(*st['dur']), 'tie': False, 'syl': not (st['slur'] or st['beam'] or st['melisma'] or st['tie_next'])}
            st['tie_next'] = False
            out.append(n)
            st['at'] += n['len']
            i = k + (2 if dur else 1)
            continue
        if t == '<<':
            # The voices: { … } blocks, between them \\ or \new Voice [\with { … }].
            j, bodies = i + 1, []
            while toks[j] != '>>':
                if toks[j] == '{':
                    k = block_end(toks, j)
                    bodies.append(toks[j + 1:k])
                    j = k + 1
                elif toks[j] == r'\with':
                    j = block_end(toks, j + 1) + 1
                elif toks[j] in ('\\\\', r'\new', 'Voice'):
                    j += 1
                else:
                    k = j
                    while toks[k] not in ('\\\\', '>>'):
                        k += 1
                    bodies.append(toks[j:k])
                    j = k
            start, ends, last_dur, first_state = st['at'], [], st['dur'], None
            for k, body in enumerate(bodies):
                # The default length runs on through the text, from one voice into the next.
                sub = dict(st, at=start, dur=last_dur)
                into = out if (k == 0 or keep_all) else []
                parse_tokens(body, sub, into, keep_all)
                ends.append(sub['at'])
                last_dur = sub['dur']
                if k == 0:
                    first_state = sub
            st.update({kk: first_state[kk] for kk in ('slur', 'beam', 'melisma', 'tie_next', 'grace_slur')})
            st['at'], st['dur'] = max(ends), last_dur
            if keep_all:
                out.sort(key=lambda n: n['at'])
            i = j + 1
            continue
        if t == r'\clef':
            i += 2
            continue
        if t in IGNORED or t == '|' or t.startswith(('#', '"')) or (len(t) <= 2 and t[0] in '-^_'):
            i += 1
            continue
        if t == '(':
            st['slur'] = True; i += 1; continue
        if t == ')':
            if st['grace_slur']:
                st['grace_slur'] = False
            else:
                st['slur'] = False
            i += 1
            continue
        if t == '[':
            st['beam'] = True; i += 1; continue
        if t == ']':
            st['beam'] = False; i += 1; continue
        if t == r'\melisma':
            st['melisma'] = True; i += 1; continue
        if t == r'\melismaEnd':
            st['melisma'] = False; i += 1; continue
        if t == '~':
            if out:
                out[-1]['tie'] = True
            st['tie_next'] = True
            i += 1
            continue
        m = NOTE.fullmatch(t)
        if m:
            step, alter, marks, _, d, dots, mult = m.groups()
            if d:
                st['dur'] = (d, dots, mult)
            letter, semis = STEPS[step]
            octave = 3 + marks.count("'") - marks.count(',')
            n = {'at': st['at'], 'step': letter, 'alter': ALTER[alter], 'octave': octave, 'midi': 12 * (octave + 1) + semis + ALTER[alter],
                 'len': length(*st['dur']), 'tie': False,
                 # Busy before this note began: a slur, beam or \melisma started on an earlier note, or tied from one.
                 'syl': not (st['slur'] or st['beam'] or st['melisma'] or st['tie_next'])}
            st['tie_next'] = False
            out.append(n)
            st['at'] += n['len']
            i += 1
            continue
        m = REST.fullmatch(t)
        if m:
            kind, d, dots, mult = m.groups()
            if d:
                st['dur'] = (d, dots, mult)
            st['at'] += length(*st['dur'])
            i += 1
            continue
        if t in ('{', '}'):
            i += 1
            continue
        raise ValueError(f'unknown: {t!r} near {" ".join(toks[max(0, i - 5):i + 5])}')


def parse_lyrics(text):
    """The syllables in order: (text, syllabic)."""
    s = strip_comments(text)
    while True:
        m = re.search(r'\\repeat\s+unfold\s+(\d+)\s*\{([^{}]*)\}', s)
        if not m:
            break
        s = s[:m.start()] + ' '.join([m.group(2)] * int(m.group(1))) + s[m.end():]
    toks = re.findall(r'"[^"]*"|\S+', s)
    syl, joined = [], False
    for t in toks:
        if t == '--':
            joined = True
            continue
        if t in ('__', '_'):
            if t == '_':
                syl.append(['', 'single'])
            continue
        if t.startswith('\\'):
            raise ValueError(f'lyrics: {t}')
        text_ = t.strip('"').replace(' ', '‿')
        if joined and syl:
            syl[-1][1] = 'begin' if syl[-1][1] in ('single', 'begin') else 'middle'
            syl.append([text_, 'end'])
        else:
            syl.append([text_, 'single'])
        joined = False
    return syl


KEYS = {('do', 'major'): 0, ('sol', 'major'): 1, ('re', 'major'): 2, ('la', 'major'): 3, ('mi', 'major'): 4, ('fa', 'major'): -1,
        ('sib', 'major'): -2, ('mib', 'major'): -3, ('lab', 'major'): -4, ('la', 'minor'): 0, ('mi', 'minor'): 1, ('si', 'minor'): 2,
        ('re', 'minor'): -1, ('sol', 'minor'): -2, ('do', 'minor'): -3, ('fa', 'minor'): -4, ('fad', 'minor'): 3}


def parse_global(text):
    s = strip_comments(text)
    keys = re.findall(r'\\key\s+(\w+)\s+\\(major|minor)', s)
    times = re.findall(r'\\time\s+(\d+)/(\d+)', s)
    partial = re.search(r'\\partial\s+(\d+)(\.*)', s)
    tempo = re.search(r'\\tempo\s+"([^"]+)"', s)
    midi_tempo = re.search(r'\\midiTempo\s+#(\d+)', s)
    return {
        'fifths': KEYS[keys[0]], 'mode': keys[0][1], 'keys': len(set(keys)),
        'time': tuple(int(x) for x in times[0]), 'times': len(set(times)),
        'partial': length(partial.group(1), partial.group(2), None) if partial else F(0),
        'tempo': tempo.group(1) if tempo else None, 'bpm': int(midi_tempo.group(1)) if midi_tempo else None,
    }


TYPES = {F(8): ('breve', 0), F(6): ('whole', 1), F(4): ('whole', 0), F(3): ('half', 1), F(7, 2): ('half', 2), F(2): ('half', 0),
         F(3, 2): ('quarter', 1), F(7, 4): ('quarter', 2), F(1): ('quarter', 0), F(3, 4): ('eighth', 1), F(1, 2): ('eighth', 0),
         F(3, 8): ('16th', 1), F(1, 4): ('16th', 0), F(1, 8): ('32nd', 0), F(3, 16): ('32nd', 1)}


def measures(g, total):
    """Each bar's (start, length): the pickup first, if there is one."""
    bar = F(4 * g['time'][0], g['time'][1])
    out, at = [], F(0)
    if g['partial']:
        out.append((F(0), g['partial']))
        at = g['partial']
    while at < total:
        out.append((at, bar))
        at += bar
    return out


def part_xml(pid, notes, bars, g, clef, words=None, first=True):
    """One part's <part>: its notes in their bars (a note crossing a bar line tied over), rests between, the words."""
    xs = [f'<part id="{pid}">']
    k = 0
    syl = iter(words or [])
    pending = []  # pieces of a note crossing bar lines
    for bi, (start, blen) in enumerate(bars):
        end = start + blen
        implicit = ' implicit="yes"' if g['partial'] and bi == 0 else ''
        xs.append(f'<measure number="{bi + (0 if g["partial"] else 1)}"{implicit}>')
        if bi == 0:
            fifths = g['fifths']
            c = {'G': '<sign>G</sign><line>2</line>', 'G8': '<sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change>', 'F': '<sign>F</sign><line>4</line>', 'C3': '<sign>C</sign><line>3</line>'}[clef]
            xs.append(f'<attributes><divisions>{DIVS}</divisions><key><fifths>{fifths}</fifths><mode>{g["mode"]}</mode></key>'
                      f'<time><beats>{g["time"][0]}</beats><beat-type>{g["time"][1]}</beat-type></time><clef>{c}</clef></attributes>')
            if first and g['tempo']:
                sound = f'<sound tempo="{g["bpm"]}"/>' if g['bpm'] else ''
                xs.append(f'<direction placement="above"><direction-type><words>{g["tempo"]}</words></direction-type>{sound}</direction>')
        at = start
        while at < end:
            if pending:
                n, piece_at, rest_len, tie_in = pending.pop()
            elif k < len(notes) and notes[k]['at'] < end:
                n = notes[k]
                if n['at'] > at:
                    gap = n['at'] - at
                    xs.append(rest_xml(gap))
                    at += gap
                    continue
                k += 1
                piece_at, rest_len, tie_in = n['at'], n['len'], False
            else:
                xs.append(rest_xml(end - at))
                at = end
                break
            here = min(rest_len, end - piece_at)
            more = rest_len - here
            # A length no single written note has (two and a half beats) as written notes tied.
            pieces = split_len(here)
            for pk, pl in enumerate(pieces):
                last = pk == len(pieces) - 1
                xs.append(note_xml(n, pl, tie_in or pk > 0, (not last) or more > 0 or n.get('tie'), (n.get('lyric') if not (tie_in or pk > 0) else None)))
            at = piece_at + here
            if more > 0:
                pending.append((n, end, more, True))
        xs.append('</measure>')
    xs.append('</part>')
    return '\n'.join(xs)


def rest_xml(d):
    out = []
    for piece in split_len(d):
        t = TYPES.get(piece)
        typ = f'<type>{t[0]}</type>' + '<dot/>' * t[1] if t else ''
        out.append(f'<note><rest/><duration>{int(piece * DIVS)}</duration><voice>1</voice>{typ}</note>')
    return ''.join(out)


def split_len(d):
    """A length as written notes (whole, half…, dotted where it fits)."""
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


def note_xml(n, d, tie_in, tie_out, syl):
    t = TYPES.get(d)
    typ = f'<type>{t[0]}</type>' + '<dot/>' * t[1] if t else ''
    alter = f'<alter>{n["alter"]}</alter>' if n['alter'] else ''
    ties = ('<tie type="stop"/>' if tie_in else '') + ('<tie type="start"/>' if tie_out else '')
    tied = ('<tied type="stop"/>' if tie_in else '') + ('<tied type="start"/>' if tie_out else '')
    notations = f'<notations>{tied}</notations>' if tied else ''
    chord = ''
    for step, alt, octv, _ in n.get('extra', []):
        a = f'<alter>{alt}</alter>' if alt else ''
        chord += (f'<note><chord/><pitch><step>{step}</step>{a}<octave>{octv}</octave></pitch><duration>{int(d * DIVS)}</duration>{ties}'
                  f'<voice>1</voice>{typ}{notations}</note>')
    lyric = ''
    if syl and syl[0]:
        lyric = f'<lyric number="1"><syllabic>{syl[1]}</syllabic><text>{syl[0]}</text></lyric>'
    return (f'<note><pitch><step>{n["step"]}</step>{alter}<octave>{n["octave"]}</octave></pitch><duration>{int(d * DIVS)}</duration>{ties}'
            f'<voice>1</voice>{typ}{notations}{lyric}</note>' + chord)


VOICES = [('S', 'Soprano', 'vcanto', 'lyrics1', 'G'), ('A', 'Alto', 'valto', 'lyrics2', 'G'), ('T', 'Tenor', 'vtenore', 'lyrics3', 'G8'), ('B', 'Bass', 'vbasso', 'lyrics4', 'F')]
STRINGS = [('V1', 'Violin 1', 'violino1', 'G'), ('V2', 'Violin 2', 'violino2', 'G'), ('VA', 'Viola', 'viola', 'C3'), ('VC', 'Violoncello', 'bassi', 'F')]


def convert(folder, out_path, leave_out=frozenset()):
    g = parse_global(open(os.path.join(folder, 'global.ily')).read())
    parts, report = [], {'time_changes': g['times'] > 1, 'key_changes': g['keys'] > 1}
    voices = VOICES
    if not os.path.exists(os.path.join(folder, 'vcanto.ily')):
        voices = [('S1', 'Soprano 1', 'vcanto1', 'lyrics11', 'G'), ('S2', 'Soprano 2', 'vcanto2', 'lyrics12', 'G')] + VOICES[1:]
    for pid, name, f, lf, clef in voices:
        notes, end = parse_voice(open(os.path.join(folder, f + '.ily')).read())
        words = parse_lyrics(open(os.path.join(folder, lf + '.ily')).read())
        takes = sum(1 for n in notes if n['syl'])
        report[pid] = {'notes': len(notes), 'syllables': len(words), 'takes': takes, 'end': float(end)}
        parts.append((pid, name, notes, end, clef, words))
    for pid, name, f, clef in STRINGS:
        if pid in leave_out:
            continue
        try:
            notes, end = parse_voice(open(os.path.join(folder, f + '.ily')).read())
            parts.append((pid, name, notes, end, clef, None))
        except (ValueError, AssertionError, IndexError, KeyError) as e:
            report[pid] = f'left out: {str(e)[:80]}'
    for pid, name, notes, end, clef, words in parts:
        if words is None:
            continue
        it = iter(words)
        for n in notes:
            if n['syl']:
                n['lyric'] = next(it, None)
    sung = [p for p in parts if p[5] is not None]
    for pid, name, notes, end, clef, words in sung:
        short = [n for n in notes if n['syl'] and n.get('lyric') is None]
        if not short:
            continue
        for other in sung:
            if other[0] == pid:
                continue
            at = {(n['at'], n['midi']): n.get('lyric') for n in other[2] if n.get('lyric')}
            if all((n['at'], n['midi']) in at for n in short):
                for n in short:
                    n['lyric'] = at[(n['at'], n['midi'])]
                report[pid]['words from'] = other[0]
                break
    total = max(p[3] for p in parts)
    bars = measures(g, total)
    xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<score-partwise version="3.1">',
           '<work><work-title>Messiah</work-title></work>', '<identification><creator type="composer">George Frideric Handel</creator>'
           '<rights>Nicolas Sceaux, the Mutopia Project, after Chrysander (1902); Creative Commons Attribution 3.0</rights></identification>', '<part-list>']
    for pid, name, *_ in parts:
        short = {'S': 'S.', 'S1': 'S. 1', 'S2': 'S. 2', 'A': 'A.', 'T': 'T.', 'B': 'B.', 'V1': 'Vln. 1', 'V2': 'Vln. 2', 'VA': 'Vla.', 'VC': 'Vc.'}[pid]
        xml.append(f'<score-part id="{pid}"><part-name>{name}</part-name><part-abbreviation>{short}</part-abbreviation></score-part>')
    xml.append('</part-list>')
    for k, (pid, name, notes, end, clef, words) in enumerate(parts):
        xml.append(part_xml(pid, notes, bars, g, clef, words, first=(k == 0)))
    xml.append('</score-partwise>')
    with zipfile.ZipFile(out_path, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('META-INF/container.xml', '<?xml version="1.0" encoding="UTF-8"?><container><rootfiles><rootfile full-path="score.xml"/></rootfiles></container>')
        z.writestr('score.xml', '\n'.join(xml))
    report['bars'] = len(bars)
    return parts, report


def check_midi(parts, mids):
    """Every part against the edition's MIDI: the movement's file found by its notes, each part's track by its notes,
    at the offset most of its notes share (a MIDI may hold the air before the chorus); the share of the part's notes
    with the same pitch at the same beat. Returns (score, file, {part: (share, offset)})."""
    from collections import Counter
    mine = {pid: [(float(n['at']), n['midi']) for k, n in enumerate(notes) if not (k and notes[k - 1]['tie'] and notes[k - 1]['midi'] == n['midi'])] for pid, _, notes, *_ in parts}
    best = None
    for f in sorted(os.listdir(mids)):
        if not f.endswith('.mid'):
            continue
        tracks = [notes for _, notes in read_midi(os.path.join(mids, f)) if notes]
        if not tracks:
            continue
        sets = [set((round(s, 3), p) for s, d, p in t) for t in tracks]
        per = {}
        for pid, ns in mine.items():
            got = (0.0, 0.0)
            for t, st in zip(tracks, sets):
                by_pitch = {}
                for s_, d, p in t:
                    by_pitch.setdefault(p, []).append(s_)
                offs = Counter(round(s2 - s1, 3) for s1, p in ns[:60] for s2 in by_pitch.get(p, []))
                for off, _ in offs.most_common(3):
                    share = sum(1 for s1, p in ns if (round(s1 + off, 3), p) in st) / max(1, len(ns))
                    if share > got[0]:
                        got = (share, off)
            per[pid] = got
        score = sum(v[0] for k, v in per.items() if k[0] in 'SATB')
        if not best or score > best[0]:
            best = (score, f, per)
    return best


if __name__ == '__main__':
    root, mids, out = sys.argv[1:4]
    only = sys.argv[4:]
    os.makedirs(out, exist_ok=True)
    messiah = os.path.join(root, 'Haendel', 'Oratorio', 'Messiah')
    folders = only or sorted(d for d in os.listdir(messiah) if d.endswith('chorus'))
    summary = {}
    for d in folders:
        try:
            parts, rep = convert(os.path.join(messiah, d), os.path.join(out, d + '.mxl'))
        except Exception as e:  # noqa: BLE001
            print(f'{d:10s} FAILED {e}')
            continue
        best = check_midi(parts, mids)
        rep['midi'] = {'file': best[1], **{p: round(v[0], 4) for p, v in best[2].items() if p[0] in 'SATB'}}
        bad = [p for p, v in best[2].items() if p[0] not in 'SATB' and v[0] < 0.98]
        if bad:
            parts, rep = convert(os.path.join(messiah, d), os.path.join(out, d + '.mxl'), leave_out=set(bad))
            rep['midi'] = {'file': best[1], **{p: round(v[0], 4) for p, v in best[2].items() if p[0] in 'SATB'}}
            rep['strings left out'] = ', '.join(f'{p} {best[2][p][0]:.0%}' for p in bad)
        summary[d] = rep
        vs = [p for p in rep['midi'] if p != 'file']
        sy = ' '.join(f"{p} {rep[p]['takes']}/{rep[p]['syllables']}" for p in vs)
        mi = ' '.join(f"{p} {rep['midi'][p]:.1%}" for p in vs)
        flags = ' '.join(k for k in ('time_changes', 'key_changes') if rep[k]) + ' ' + ' '.join(f'{k}: {v[:40]}' for k, v in rep.items() if isinstance(v, str))
        print(f"{d:10s} {rep['bars']:3d} bars | notes taking a syllable/syllables: {sy} | MIDI {best[1]}: {mi} {flags}")
    json.dump(summary, open(os.path.join(out, 'summary.json'), 'w'), indent=1, default=str)
