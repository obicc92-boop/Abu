"""English words, for checking a library song's words (scripts/library-choose.py) and putting its syllables back into
words where an upload split a word without its hyphen (scripts/library-finish.py, `rejoin_rows`)."""
import re

DICT = {w.strip().lower() for w in open('/usr/share/dict/words')}
# Old and church words the dictionary lacks, and hymnals' contractions.
DICT |= set("""thee thou thy thine ye hath doth art wilt shalt canst dost didst hast o'er e'er ne'er 'tis 'twas ev'ry heav'n heav'nly
pow'r flow'r wond'rous ev'n giv'n th' o amen alleluia hallelujah hosanna emmanuel immanuel israel bethlehem jesus christ
christ's god's lord's israel's jordan zion judah david's david noel nowell gloria excelsis deo emmanuel's saviour savior
behold redeemer's thro' thro thru o'ershadow wenceslas stephen moses pharaoh egypt oh hallowed prophesy prophesied
cherubim seraphim ere yonder newborn virgin virgin's mary's 'mid amid lo e'en whate'er where'er whene'er
i'm i'll we'll you'll they'll he'll she'll it's there's that's what's let's don't won't can't isn't ain't i've we've
you've i'd we'd you'd he's she's who's where's here's thou'rt e'er o'erwhelm""".split())
# Irregular and old forms the dictionary doesn't list ("feet", "saith", "whoso").
DICT |= set("""feet teeth men women children saith sayeth whoso whosoever whatsoever""".split())
# British spellings, as the oratorios' English words are printed (the dictionary is American).
DICT |= set("""honour honours honoured honourable saviour saviour's counsellor labour labours laboured favour favoured
splendour valour clamour harbour behaviour colour colours rumour endeavour fervour ardour succour succoured""".split())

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


def bare(t):
    """A sung syllable's letters (no punctuation, no hyphen)."""
    return re.sub(r"[^A-Za-zëï'’]", '', t).replace('’', "'")


def rejoin_rows(rows, report):
    """One part's W rows with the words an upload split without a hyphen ("glo ry,", "Sav ior!") joined again: a
    word that isn't a word is joined to the next (or else the one before, or the next two) where they make one, up to
    three times. Only a fragment is ever joined, so two real words side by side never are, and never across a
    phrase's punctuation. The syllables stay in their rows and order; only where a word ends changes (a word running
    on to the next row ends its row with "-", as the format writes it). Words still not words go in `report`."""
    rows_syl, ends = [], set()
    for ri, r in enumerate(rows):
        syl = []
        for t in r.split():
            if t in ('_', '-'):
                syl.append((t, True))
                continue
            parts = [x for x in t.replace('\u00ad', '-').split('-') if x]
            for x in parts:
                syl.append((x, False))
            if parts and not t.endswith('-'):
                ends.add((ri, len(syl) - 1))
        rows_syl.append(syl)
    flat = [(ri, k) for ri, row in enumerate(rows_syl) for k, (_, ps) in enumerate(row) if not ps]
    words, cur = [], []
    for pos in flat:
        cur.append(pos)
        if pos in ends:
            words.append(cur)
            cur = []
    if cur:
        words.append(cur)
    text = lambda w: ''.join(bare(rows_syl[ri][k][0]) for ri, k in w)
    stops = lambda w: bool(re.search(r"[.,;:!?]$", rows_syl[w[-1][0]][w[-1][1]][0]))
    j = 0
    while j < len(words):
        for _ in range(3):
            w = words[j]
            if known(text(w)):
                break
            nxt = words[j + 1] if j + 1 < len(words) else None
            prev = words[j - 1] if j > 0 else None
            if nxt and not stops(w) and known(text(w + nxt)):
                words[j:j + 2] = [w + nxt]
            elif prev and not stops(prev) and known(text(prev + w)):
                words[j - 1:j + 1] = [prev + w]
                j -= 1
            elif nxt and j + 2 < len(words) and not stops(w) and not stops(nxt) and known(text(w + nxt + words[j + 2])):
                words[j:j + 3] = [w + nxt + words[j + 2]]
            else:
                break
        if text(words[j]) and not known(text(words[j])):
            report.append('-'.join(bare(rows_syl[ri][k][0]) for ri, k in words[j]))
        j += 1
    last = {w[-1] for w in words}
    out = []
    for ri, row in enumerate(rows_syl):
        toks, cur = [], ''
        for k, (t, ps) in enumerate(row):
            if ps:
                if cur:
                    toks.append(cur)
                    cur = ''
                toks.append(t)
                continue
            cur += t + ('' if (ri, k) in last else '-')
            if (ri, k) in last:
                toks.append(cur)
                cur = ''
        if cur:
            toks.append(cur)
        out.append(' '.join(toks))
    return out
