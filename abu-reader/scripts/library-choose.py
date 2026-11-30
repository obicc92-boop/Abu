"""Chooses one upload of each work for the starting library (data/library/converted.json, from
scripts/library-convert.ts): exact (plays back exactly the score), no reading errors, with words, its melody agreeing
with at least one other upload of the same work (a copy made with a mistake in it won't), four parts before fewer,
then the most liked. Writes data/library/chosen.json and prints why each work was kept or left out.
"""
import json, os, re
from difflib import SequenceMatcher

here = os.path.dirname(__file__)
d = os.path.join(here, '..', 'data', 'library')
conv = json.load(open(os.path.join(d, 'converted.json')))
works = {w['id']: w for w in json.load(open(os.path.join(d, 'candidates.json')))['works']}

DICT = {w.strip().lower() for w in open('/usr/share/dict/words')}
# Old and church words the dictionary lacks, and hymnals' contractions.
DICT |= set("""thee thou thy thine ye hath doth art wilt shalt canst dost didst hast o'er e'er ne'er 'tis 'twas ev'ry heav'n heav'nly
pow'r flow'r wond'rous ev'n giv'n th' o amen alleluia hallelujah hosanna emmanuel immanuel israel bethlehem jesus christ
christ's god's lord's israel's jordan zion judah david's david noel nowell gloria excelsis deo emmanuel's saviour savior
behold redeemer's thro' thro thru o'ershadow wenceslas stephen moses pharaoh egypt oh hallowed prophesy prophesied
cherubim seraphim ere yonder newborn virgin virgin's mary's 'mid amid lo e'en whate'er where'er whene'er
i'm i'll we'll you'll they'll he'll she'll it's there's that's what's let's don't won't can't isn't ain't i've we've
you've i'd we'd you'd he's she's who's where's here's thou'rt e'er o'erwhelm""".split())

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

def words_qa(u, lang):
    """Words that aren't words (an English song only), and whether every part sings the same words."""
    per = rows_words(u['text'])
    flat = [w for ws in per.values() for w in ws]
    bad = []
    for w in flat:
        clean = re.sub(r"[^A-Za-zëï'’]", '', w).replace('’', "'")
        if re.search(r'\d', w):
            bad.append(w)
        elif lang == 'English' and clean and not known(clean):
            bad.append(w)
    seqs = {p: [re.sub(r"[^a-z]", '', w.lower()) for w in ws] for p, ws in per.items()}
    same = len({tuple(v) for v in seqs.values()}) <= 1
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
        if u['agree'] < 1:
            continue
        w = works[wid]
        lang = next((t for t in w['tags'] if t in ('English', 'Latin', 'French')), 'English')
        u['bad'], u['same'] = words_qa(u, lang)
        # Hymns and songs are sung to the same words in every part; part-songs and choruses (Classical) aren't.
        homophonic = 'Classical' not in w['tags']
        if u['bad'] or (homophonic and not u['same']):
            u['why_out'] = f"words: {', '.join(u['bad'][:6])}{'' if u['same'] or not homophonic else ' (parts differ)'}"
            continue
        score = (u['parts'] == 'SATB', len(u['parts']), u['agree'] + u['words_agree'], u['rating'] * 1000 + u['views'])
        if not best or score > best[0]:
            best = (score, u)
    if best:
        u = best[1]
        chosen.append({'work': wid, **{k: u[k] for k in ('mxl', 'upload', 'parts', 'bars', 'key', 'time', 'tempo', 'agree', 'words_agree', 'views', 'rating', 'license', 'text')}})
        report.append(f"KEEP {works[wid]['title'][:38]:38s} {u['parts']:5s} {u['bars']:3d} bars  key {u['key']:3s} {u['time']:4s} agrees with {u['agree']} (+{u['words_agree']} words)  [{u['upload'][:40]}]")
    else:
        why = f"{len(ok)} uploads, {sum(1 for u in ok if u['exact'])} exact, {sum(1 for u in ok if u['exact'] and len(words_of(u)) >= 6)} with words"
        outs = [u['why_out'] for u in ok if u.get('why_out')]
        if outs:
            why += f"; words failed: {outs[0][:70]}"
        report.append(f"OUT  {works[wid]['title'][:38]:38s} {why}")
json.dump(chosen, open(os.path.join(d, 'chosen.json'), 'w'), indent=1)
print('\n'.join(sorted(report)))
print(len(chosen), 'chosen;', sum(1 for c in chosen if c['parts'] == 'SATB'), 'in four parts')
