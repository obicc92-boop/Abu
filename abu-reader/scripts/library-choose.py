"""Chooses one upload of each work for the starting library (data/library/converted.json, from
scripts/library-convert.ts): exact (plays back exactly the score), no reading errors, with words, its melody agreeing
with at least one other upload of the same work (a copy made with a mistake in it won't), four parts before fewer,
then the most liked. A work no other upload agrees with keeps a choir's score whose parts make a chord on almost every
beat, marked "alone". Writes data/library/chosen.json and prints why each work was kept or left out.
"""
import json, os, re
from difflib import SequenceMatcher

here = os.path.dirname(__file__)
d = os.path.join(here, '..', 'data', 'library')
conv = json.load(open(os.path.join(d, 'converted.json')))
works = {w['id']: w for w in json.load(open(os.path.join(d, 'candidates.json')))['works']}
# Each work's known misspellings in its uploads ("typos": {syllable as written: as it should be} in library-works.json): put right by
# scripts/library-finish.py, so they don't count against an upload here.
LISTED = {w['id']: w for w in json.load(open(os.path.join(here, 'library-works.json')))}
TYPOS = {k: w.get('typos', {}) for k, w in LISTED.items()}

DICT = {w.strip().lower() for w in open('/usr/share/dict/words')}
# Old and church words the dictionary lacks, and hymnals' contractions.
DICT |= set("""thee thou thy thine ye hath doth art wilt shalt canst dost didst hast o'er e'er ne'er 'tis 'twas ev'ry heav'n heav'nly
pow'r flow'r wond'rous ev'n giv'n th' o amen alleluia hallelujah hosanna emmanuel immanuel israel bethlehem jesus christ
christ's god's lord's israel's jordan zion judah david's david noel nowell gloria excelsis deo emmanuel's saviour savior
behold redeemer's thro' thro thru o'ershadow wenceslas stephen moses pharaoh egypt oh hallowed prophesy prophesied
cherubim seraphim ere yonder newborn virgin virgin's mary's 'mid amid lo e'en whate'er where'er whene'er
i'm i'll we'll you'll they'll he'll she'll it's there's that's what's let's don't won't can't isn't ain't i've we've
you've i'd we'd you'd he's she's who's where's here's thou'rt e'er o'erwhelm""".split())

# A song's language, from its tags (only English words are looked up in the dictionary).
LANGS = {'English', 'Latin', 'French', 'German', 'Xhosa', 'Zulu', 'Slavonic', 'Igbo', 'Yoruba'}

def sanitize(text):
    """A score's slips that aren't the words: a verse's number glued to its first syllable ("1.When", "1Guide")."""
    out = []
    for line in text.split('\n'):
        if line.startswith('W '):
            line = 'W ' + ' '.join(re.sub(r"^\d+\.?(?=[A-Za-z’'])", '', t) for t in line[2:].split(' '))
        out.append(line)
    return '\n'.join(out)
SUFFIXES = ["'s", "s'", "s", "es", "ed", "d", "ing", "ly", "est", "eth", "er", "st", "'st", "'d", "n", "en"]

def known(w):
    w = w.lower().replace('’', "'").replace('ë', 'e').replace('ï', 'i').strip("'")
    if not w or w in DICT:
        return True
    # Hymnals' contractions: ev'ry, wand'ring, pow'r, heav'n, ris'n.
    if "'" in w and (w.replace("'", 'e') in DICT or w.replace("'", '') in DICT or known(w.replace("'", 'e')) if w.replace("'", 'e') != w else False):
        return True
    for suf in SUFFIXES:
        if w.endswith(suf) and len(w) > len(suf) + 1:
            stem = w[: -len(suf)]
            for cand in (stem, stem + 'e', stem[:-1] if len(stem) > 2 and stem[-1] == stem[-2] else None, stem[:-1] + 'y' if stem.endswith('i') else None):
                if cand and cand in DICT:
                    return True
    return False

def rows_words(text):
    """Each part's sung words (its W rows' syllables joined into words), by part."""
    out, part = {}, None
    for line in text.split('\n'):
        m = re.match(r"^([SATB])\s", line)
        if m:
            part = m.group(1)
            continue
        if line.startswith('W ') and part:
            toks = [t for t in line[2:].split() if t != '_']
            words, cur = [], ''
            for t in toks:
                cur += t[:-1] if t.endswith('-') else t
                if not t.endswith('-'):
                    words.append(cur)
                    cur = ''
            if cur:
                words.append(cur)
            out.setdefault(part, []).extend(words)
    return out

def fix_syllables(text, typos):
    """The W rows' syllables a work's `typos` ({syllable as written: as it should be}) names, put right, as
    scripts/library-finish.py puts them right (its punctuation and a word's "-" kept)."""
    def one(t):
        m = re.match(r"^(.*?)([.,;:!?]*-?)$", t)
        return typos.get(m.group(1), m.group(1)) + m.group(2)
    return '\n'.join('W ' + ' '.join(one(t) for t in l[2:].split(' ')) if l.startswith('W ') else l for l in text.split('\n'))

def words_qa(u, lang, typos=None):
    """Words that aren't words (an English song only), and whether every part sings the same words. A known
    misspelling (`typos`) counts as the syllable it will be put right to."""
    per = rows_words(fix_syllables(u['text'], typos) if typos else u['text'])
    flat = [w for ws in per.values() for w in ws]
    bad = []
    for w in flat:
        clean = re.sub(r"[^A-Za-zëï'’]", '', w).replace('’', "'")
        if re.search(r'\d', w):
            bad.append(w)
        elif lang == 'English' and clean and not known(clean):
            bad.append(w)
    seqs = {p: [re.sub(r"[^a-z]", '', w.lower()) for w in ws] for p, ws in per.items()}
    # A part with a few words of its own, all the tune's, is an echo (Guide Me's altos: "ever more").
    tune = set(max(seqs.values(), key=len)) if seqs else set()
    full = {tuple(v) for v in seqs.values() if not (len(v) <= 6 and set(v) <= tune)}
    same = len(full) <= 1
    return sorted(set(bad)), same

def words_of(u):
    return re.findall(r"[a-z]+", (u.get('words') or '').lower().replace('-', ''))

def agree(a, b, n=40):
    x, y = a[:n], b[:n]
    if min(len(x), len(y)) < 12:
        return 0
    # The same tune in another octave, or written from another doh's octave, still agrees.
    sx = [v % 12 for v in x]; sy = [v % 12 for v in y]
    return SequenceMatcher(None, sx, sy, autojunk=False).ratio()

# An arrangement for instruments isn't a choir's, whatever its lines look like ("Joy to the World (Piano solo)").
INSTRUMENTAL = re.compile(r"piano solo|for piano|instrumental|guitar|violin|flute|clarinet|trumpet|organ solo|harp|ukulele|handbell|brass", re.I)

BAND = re.compile(r"trumpet|cornet|horn|trombone|tuba|euphonium|flute|piccolo|oboe|bassoon|clarinet|sax|recorder|violin|viola|cello|contrabass|double bass|guitar|ukulele|banjo|mandolin|harp|bells?\b|xylophone|marimba|vibraphone|timpani|drum|strings|quartet|ensemble", re.I)

def music_of(u):
    """The song's lines without its heading (title, composer), to tell a copy of the same file from another."""
    return '\n'.join(l for l in u['text'].split('\n') if re.match(r"^[SATBW]\s", l))

# Chords the parts may make on a beat: triads, sevenths and suspensions, in any key, any inversion, any notes of them.
CHORDS = [{0, 4, 7}, {0, 3, 7}, {0, 3, 6}, {0, 4, 8}, {0, 4, 7, 10}, {0, 3, 7, 10}, {0, 3, 6, 10}, {0, 4, 7, 11}, {0, 3, 6, 9}, {0, 5, 7}, {0, 2, 7}]
TEMPLATES = [frozenset((x + r) % 12 for x in c) for c in CHORDS for r in range(12)]

def chordal(pcs):
    return any(pcs <= t for t in TEMPLATES)

def sounding_at(u, t):
    """The notes (as pitch classes) every part sings at beat t."""
    pcs = set()
    for evs in u['events'].values():
        for st, du, v in evs:
            if st <= t + 1e-6 < st + du:
                pcs.add(v % 12)
                break
    return pcs

def part_check(u, others):
    """Each part: how near the same part of the nearest other upload (not a copy of this one) comes, and the beats
    where this one differs from it and the parts then make no chord. Two arrangers' parts can differ (a hymnal's
    passing note); a wrong note almost always clashes with the other parts."""
    mine = music_of(u)
    indep = [v for v in others if v.get('voices') and v.get('events') and music_of(v) != mine]
    out = {}
    for p, seq in u['voices'].items():
        a = [x % 12 for x in seq]
        best, best_r = None, 0
        for v in indep:
            if p not in v['voices'] or len(v['voices'][p]) < 12:
                continue
            b = [x % 12 for x in v['voices'][p]]
            n = min(len(a), len(b))
            r = SequenceMatcher(None, a[:n], b[:n], autojunk=False).ratio()
            if r > best_r:
                best, best_r = v, r
        clashes = []
        if best:
            b = [x % 12 for x in best['voices'][p]]
            n = min(len(a), len(b))
            differ = [i for op, i1, i2, j1, j2 in SequenceMatcher(None, a[:n], b[:n], autojunk=False).get_opcodes() if op != 'equal' for i in range(i1, i2)]
            # Past the other's end there's nothing to compare: every note there is tested.
            for i in differ + list(range(n, len(a))):
                t = u['starts'][p][i]
                if abs(t - round(t)) < 1e-6:
                    pcs = sounding_at(u, t)
                    if not chordal(pcs):
                        clashes.append((t, sorted(pcs)))
        out[p] = {'near': round(best_r, 2), 'to': best['upload'] if best else None, 'clashes': clashes}
    return out

def sound_faults(u, homophonic):
    """What library-quality.ts found wrong with the parts, if anything (see there)."""
    q = u.get('quality')
    if not q:
        return 'no quality figures'
    out = []
    if q['dropped'] > max(2, 0.02 * q['notes']):
        out.append(f"{q['dropped']} notes no part has")
    if q['leaps']:
        out.append(f"leaps {q['leaps'][0]}")
    if q['range']:
        out.append(f"out of range {q['range'][0]}")
    # Swapped parts cross for long; an arranger's crossing is a note or two (Silent Night's bass at "Christ the
    # Saviour", 2.8%).
    if q['crossed'].get('AS', 0) > 0.05 or q['crossed'].get('BT', 0) > 0.05:
        out.append(f"crossed {q['crossed']}")
    if homophonic and any(r > 4 for r in q['longestRest'].values()):
        out.append(f"a part rests while the tune sings {q['longestRest']}")
    return '; '.join(out)

chosen, report = [], []
for wid, ups in conv.items():
    ok = [u for u in ups if not u.get('failed')]
    best = None
    for u in ok:
        u['text'] = sanitize(u.get('text', ''))
        if not u['exact'] or u['errors'] or len(words_of(u)) < 6:
            continue
        others = [v for v in ok if v is not u and v['mxl'] != u['mxl']]
        mel = [agree(u['melody'], v['melody']) for v in others]
        u['agree'] = sum(1 for m in mel if m >= 0.9)
        wa = words_of(u)[:10]
        u['words_agree'] = sum(1 for v in others if words_of(v)[:10] == wa)
        # No other upload sings the same tune: only a choir's score (three parts or more) whose parts make a chord on
        # almost every beat is kept, as a wrong note nearly always clashes; marked so the admin knows (below).
        u['alone'] = u['agree'] < 1
        if u['alone'] and len(u['parts']) < 3:
            continue
        w = works[wid]
        lang = next((t for t in w['tags'] if t in LANGS), 'English')
        u['bad'], u['same'] = words_qa(u, lang, TYPOS.get(wid))
        # Hymns and songs are sung to the same words in every part; part-songs and choruses (Classical) aren't.
        homophonic = 'Classical' not in w['tags']
        # A work whose words are given (library-works.json "words"), or are to be learnt from all its uploads ("join"),
        # has its syllables joined into those words and its misspellings put right by scripts/library-finish.py,
        # which reports any it can't place: checked there.
        if not (LISTED[wid].get('words') or LISTED[wid].get('join')) and (u['bad'] or (homophonic and not u['same'])):
            u['why_out'] = f"words: {', '.join(u['bad'][:6])}{'' if u['same'] or not homophonic else ' (parts differ)'}"
            continue
        # Brass, strings, woodwind, guitar: an arrangement for them, not a choir's (a hymn written for piano or
        # organ is the choir's four parts).
        if INSTRUMENTAL.search(u['upload']) or any(BAND.search(n) for n in u.get('partNames', [])):
            u['why_out'] = f"for instruments: {u['upload'][:40]} {u.get('partNames', [])[:3]}"
            continue
        faults = sound_faults(u, homophonic)
        if faults:
            u['why_out'] = f"parts: {faults}"
            continue
        # Every part, not only the tune, agrees with the same part in another upload: Jesus Christ Is Risen's
        # tune agreed, its bass an octave out and its tenor's alleluias didn't (30 November 2026).
        if u['alone']:
            beats = sorted({round(st) for evs in u['events'].values() for st, du, v in evs if abs(st - round(st)) < 1e-6})
            off = [t for t in beats if len(sounding_at(u, t)) >= 3 and not chordal(sounding_at(u, t))]
            if len(off) > 0.04 * len(beats):
                u['why_out'] = f"alone: {len(off)} of {len(beats)} beats make no chord"
                continue
            u['part_agree'] = {p: None for p in u['voices']}
            u['off_beats'] = f"{len(off)} of {len(beats)}"
            score = (False, u['parts'] == 'SATB', len(u['parts']), 0, u['rating'] * 1000 + u['views'])
            if not best or score > best[0]:
                best = (score, u)
            continue
        checked = part_check(u, others)
        far = [f"{p} {c['near']}" for p, c in checked.items() if c['near'] < 0.8]
        clash = [f"{p} beat {c['clashes'][0][0]}" for p, c in checked.items() if c['clashes']]
        if far or clash:
            u['why_out'] = f"parts: {'no near other ' + ', '.join(far) if far else ''}{'; ' if far and clash else ''}{'clash at ' + ', '.join(clash) if clash else ''}"
            continue
        u['part_agree'] = {p: c['near'] for p, c in checked.items()}
        score = (True, u['parts'] == 'SATB', len(u['parts']), u['agree'] + u['words_agree'], u['rating'] * 1000 + u['views'])
        if not best or score > best[0]:
            best = (score, u)
    if best:
        u = best[1]
        chosen.append({'work': wid, **{k: u[k] for k in ('mxl', 'upload', 'composer', 'parts', 'bars', 'key', 'time', 'tempo', 'agree', 'words_agree', 'part_agree', 'views', 'rating', 'license', 'text')}, 'alone': u['alone']})
        parts_ok = f"ALONE, off the chord on {u['off_beats']} beats" if u['alone'] else 'parts ' + ' '.join(f"{p}{n}" for p, n in u['part_agree'].items())
        report.append(f"KEEP {works[wid]['title'][:38]:38s} {u['parts']:5s} {u['bars']:3d} bars  key {u['key']:3s} {u['time']:4s} tune agrees with {u['agree']}, {parts_ok}  [{u['upload'][:40]}]")
    else:
        why = f"{len(ok)} uploads, {sum(1 for u in ok if u['exact'])} exact, {sum(1 for u in ok if u['exact'] and len(words_of(u)) >= 6)} with words"
        outs = [u['why_out'] for u in ok if u.get('why_out')]
        if outs:
            why += f"; e.g. {outs[0][:90]}"
        report.append(f"OUT  {works[wid]['title'][:38]:38s} {why}")
json.dump(chosen, open(os.path.join(d, 'chosen.json'), 'w'), indent=1)
print('\n'.join(sorted(report)))
print(len(chosen), 'chosen;', sum(1 for c in chosen if c['parts'] == 'SATB'), 'in four parts')
