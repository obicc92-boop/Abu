"""Finishes the chosen songs (data/library/chosen.json) for the library: each one's title, composer line and tags; the
first verse's words checked against the right text (below), typos in the uploads put right, syllables split by
spaces joined into their words again ("per-fo ra-tum"), verse numbers off the first syllable, and repeat signs that
only mean "the next verse" taken off. No note changes: scripts/library-check.ts proves it. Writes
data/library/final.json.
"""
import json, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from library_words import rejoin_rows  # noqa: E402

here = os.path.dirname(__file__)
d = os.path.join(here, '..', 'data', 'library')
# --review: the songs for an admin to check line by line (scripts/library-review.ts: review.json, a line of sol-fa
# for each line of the sheet), finished the same way but keeping every repeat sign, as the sheet beside it shows
# them; to final-review.json.
REVIEW = '--review' in sys.argv
chosen = {c['work']: c for c in json.load(open(os.path.join(d, 'review.json' if REVIEW else 'chosen.json')))}
WORKS = {w['id']: w for w in json.load(open(os.path.join(here, 'library-works.json')))}

# Each song as it goes in the library: title, words and music by whom, tags, the first verse's words as they should
# be (only the words matter, for checking every word sung), and the uploads' typos put right (same syllables).
SONGS = {
 'amazing-grace': ('Amazing Grace', 'John Newton · American folk tune (New Britain)', ['Hymn', 'English'],
   "Amazing grace! How sweet the sound That saved a wretch like me! I once was lost, but now am found, Was blind, but now I see. Amen.", {}),
 'abide-with-me': ('Abide with Me', 'Henry F. Lyte · William H. Monk', ['Hymn', 'English'],
   "Abide with me; fast falls the eventide; The darkness deepens; Lord, with me abide; When other helpers fail and comforts flee, Help of the helpless, O abide with me.", {}),
 'it-is-well': ('It Is Well with My Soul (Tenor and Bass)', 'Horatio G. Spafford · Philip P. Bliss', ['Hymn', 'English'],
   "When peace like a river attendeth my way, When sorrows like sea billows roll; Whatever my lot, Thou hast taught me to say, It is well, it is well with my soul. It is well with my soul, it is well, it is well with my soul.", {}),
 'what-a-friend': ('What a Friend We Have in Jesus', 'Joseph M. Scriven · Charles C. Converse', ['Hymn', 'English'],
   "What a friend we have in Jesus, All our sins and griefs to bear! What a privilege to carry Ev'rything to God in prayer! O what peace we often forfeit, O what needless pain we bear, All because we do not carry Ev'rything to God in prayer!", {}),
 'nearer-my-god': ('Nearer, My God, to Thee', 'Sarah F. Adams · Lowell Mason', ['Hymn', 'English'],
   "Nearer, my God, to thee, nearer to thee! E'en though it be a cross that raiseth me, still all my song shall be, nearer, my God, to thee; nearer, my God, to thee, nearer to thee!", {}),
 'joyful-joyful': ('Joyful, Joyful, We Adore Thee', 'Henry van Dyke · Ludwig van Beethoven', ['Hymn', 'English', 'Entrance'],
   "Joyful, joyful, we adore thee, God of glory, Lord of love. Hearts unfold like flow'rs before thee, praising thee their sun above. Melt the clouds of sin and sadness; drive the dark of doubt away. Giver of immortal gladness, fill us with the light of day!", {}),
 'jesus-loves-me': ('Jesus Loves Me', 'Anna B. Warner · William B. Bradbury', ['Hymn', 'English'],
   "Jesus loves me! This I know, For the Bible tells me so. Little ones to Him belong; They are weak, but He is strong. Yes, Jesus loves me! Yes, Jesus loves me! Yes, Jesus loves me! The Bible tells me so.", {}),
 'be-thou-my-vision': ('Be Thou My Vision', 'Old Irish, tr. Mary E. Byrne, versified Eleanor H. Hull · Irish tune (Slane)', ['Hymn', 'English'],
   "Be Thou my Vision, O Lord of my heart; Naught be all else to me, save that Thou art; Thou my best thought, by day or by night, Waking or sleeping, Thy presence my light.", {}),
 'guide-me': ('Guide Me, O Thou Great Redeemer', 'William Williams, tr. Peter Williams · John Hughes (Cwm Rhondda)', ['Hymn', 'English'],
   "Guide me, O thou great Redeemer, pilgrim through this barren land; I am weak, but thou art mighty; hold me with thy powerful hand. Bread of heaven, bread of heaven, feed me now and evermore, feed me now and evermore.", {'are': 'art'}),
 'old-hundredth': ('Praise God, from Whom All Blessings Flow (Old Hundredth)', 'Thomas Ken · Genevan Psalter (Louis Bourgeois)', ['Hymn', 'English', 'Thanksgiving'],
   "Praise God from whom all blessings flow; Praise him, all creatures here below; Praise him above, ye heavenly host; Praise Father, Son and Holy Ghost. Amen.", {}),
 'silent-night': ('Silent Night', 'Joseph Mohr, tr. John F. Young · Franz X. Gruber', ['Christmas', 'English'],
   "Silent night, holy night! All is calm, all is bright 'round yon virgin mother and child; holy infant, so tender and mild, sleep in heavenly peace, sleep in heavenly peace.", {}),
 'joy-to-the-world': ('Joy to the World', 'Isaac Watts · Lowell Mason, after G. F. Handel', ['Christmas', 'English'],
   "Joy to the world! The Lord is come. Let earth receive her King. Let ev'ry heart prepare Him room, and heav'n and nature sing, and heav'n and nature sing, and heav'n and heav'n and nature sing.", {}),
 'hark-the-herald': ('Hark! The Herald Angels Sing', 'Charles Wesley · Felix Mendelssohn', ['Christmas', 'English'],
   "Hark! The herald angels sing, Glory to the newborn King; Peace on earth, and mercy mild; God and sinners reconciled. Joyful, all ye nations rise, Join the triumph of the skies; With angelic hosts proclaim, Christ is born in Bethlehem! Hark! the herald angels sing, Glory to the newborn King.", {}),
 'o-little-town': ('O Little Town of Bethlehem', 'Phillips Brooks · Lewis H. Redner', ['Christmas', 'English'],
   "O little town of Bethlehem, How still we see thee lie! Above thy deep and dreamless sleep The silent stars go by; Yet in thy dark streets shineth The everlasting Light; The hopes and fears of all the years Are met in thee tonight.", {'do': 'go', 'street': 'streets'}),
 'away-in-a-manger': ('Away in a Manger', 'Anonymous · William J. Kirkpatrick', ['Christmas', 'English'],
   "Away in a manger, no crib for a bed, The little Lord Jesus laid down his sweet head. The stars in the bright sky looked down where he lay, The little Lord Jesus asleep on the hay.", {}),
 'what-child': ('What Child Is This', 'William C. Dix · English tune (Greensleeves), harm. John Stainer', ['Christmas', 'English'],
   "What child is this who, laid to rest, On Mary's lap is sleeping? Whom angels greet with anthems sweet, While shepherds watch are keeping? This, this is Christ the King, Whom shepherds guard and angels sing; Haste, haste to bring him laud, The babe, the son of Mary.", {}),
 'good-king': ('Good King Wenceslas', 'John M. Neale · Piae Cantiones (1582)', ['Christmas', 'English'],
   "Good King Wenceslas look'd out On the feast of Stephen, When the snow lay round about, Deep and crisp and even; Brightly shone the moon that night, Though the frost was cruel, When a poor man came in sight, Gath'ring winter fuel.", {'ga': "gath'", "th'ring": 'ring'}),
 'we-three-kings': ('We Three Kings', 'John H. Hopkins Jr.', ['Christmas', 'English'],
   "We three kings of Orient are; Bearing gifts we traverse afar, Field and fountain, moor and mountain, Following yonder star. O star of wonder, star of night, Star with royal beauty bright, Westward leading, still proceeding, Guide us to thy perfect light. Amen.", {'kinds': 'kings'}),
 'jesus-christ-risen': ('Jesus Christ Is Risen Today', 'Lyra Davidica (1708), tr. anon.', ['Easter', 'English'],
   "Jesus Christ is ris'n today, Alleluia! Our triumphant holy day, Alleluia! Who did once upon the cross, Alleluia! Suffer to redeem our loss, Alleluia!", {}),
 'go-tell-it': ('Go, Tell It on the Mountain', 'African-American spiritual, words John W. Work II', ['Spiritual', 'Christmas', 'English'],
   "Go, tell it on the mountain, over the hills and everywhere; go, tell it on the mountain, that Jesus Christ is born. While shepherds kept their watching o'er silent flocks by night, behold, throughout the heavens there shone a holy light.", {}),
 'ave-verum': ('Ave Verum Corpus', 'W. A. Mozart (K. 618)', ['Classical', 'Latin', 'Communion'],
   "Ave, ave verum corpus natum de Maria Virgine, vere passum immolatum in cruce pro homine, cujus latus perforatum unda fluxit et sanguine, esto nobis praegustatum in mortis examine.", {}),
 'ave-maria-arcadelt': ('Ave Maria', 'Jacques Arcadelt', ['Classical', 'Latin', 'Marian'],
   "Ave Maria, gratia plena, Dominus tecum, benedicta tu in mulieribus, et benedictus fructus ventris tui, Jesus. Sancta Maria, Mater Dei, ora pro nobis peccatoribus, nunc et in hora mortis nostrae. Amen.", {}),
 'locus-iste': ('Locus Iste', 'Anton Bruckner', ['Classical', 'Latin'],
   "Locus iste a Deo factus est, inaestimabile sacramentum, irreprehensibilis est.", {}),
}
# Left out: Sicut Cervus (its soprano sings "a-qua" short of a syllable), and from chosen.json O Sacred Head (a modern
# rewording of the words), The First Nowell ("Born is the King Israel"), Once in Royal David's City (half its verse
# lost to a repeat), Cantique de Jean Racine (its French words run together) and Danny Boy (words not Weatherly's).
# Repeat signs meaning only "back for the next verse" (the first verse's words are whole without going round).
VERSE_REPEATS = {'it-is-well', 'what-a-friend', 'jesus-loves-me', 'joy-to-the-world', 'we-three-kings'}
KEYS = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11, 'Cb': 11}

letters = lambda s: re.sub(r"[^a-z]", '', s.lower().replace('ë', 'e'))

def syllables_of(body, typos):
    """A W row's syllables in order, and its "_" and "-" passes: (text, is_pass)."""
    syl = []
    for t in body.split():
        if t in ('_', '-'):
            syl.append((t, True))
            continue
        t = re.sub(r"^\d+\.?(?=[A-Za-z’'])", '', t).replace('\u00ad', '-')
        for p in t.split('-'):
            if p == '':
                continue
            bare = p.rstrip('.,;:!?')
            syl.append(((typos[bare] + p[len(bare):]) if bare in typos else p, False))
    return syl

def fix_part_rows(rows, vocab, typos, report):
    """One part's W rows, its syllables kept in their rows and order, joined into the verse's words across the rows
    (a word running on to the next line ends its line with "-")."""
    rows_syl = [syllables_of(r, typos) for r in rows]
    flat = [(ri, k) for ri, row in enumerate(rows_syl) for k, (_, ps) in enumerate(row) if not ps]
    last_of_word = set()
    j = 0
    while j < len(flat):
        best, acc = None, ''
        for k in range(j, min(len(flat), j + 9)):
            ri, si = flat[k]
            acc += letters(rows_syl[ri][si][0])
            if acc in vocab:
                best = k
        end = best if best is not None else j
        if best is None:
            report.append(rows_syl[flat[j][0]][flat[j][1]][0])
        last_of_word.add(flat[end])
        j = end + 1
    out = []
    for ri, row in enumerate(rows_syl):
        toks, cur = [], ''
        for k, (text, ps) in enumerate(row):
            if ps:
                if cur:
                    toks.append(cur)
                    cur = ''
                toks.append(text)
                continue
            last = (ri, k) in last_of_word
            cur += text + ('' if last else '-')
            if last:
                toks.append(cur)
                cur = ''
        if cur:
            toks.append(cur)
        out.append(' '.join(toks))
    return out

def unglue(line):
    """A verse's number glued to its first syllable ("1.When", "1While") off it."""
    if not line.startswith('W '):
        return line
    return 'W ' + ' '.join(re.sub(r"^\d+\.?(?=[A-Za-z’'])", '', t) for t in line[2:].split(' '))

# Pieces not in SONGS (only in review): their title, composer and tags from library-works.json, the words as the score
# has them (the admin checks them against the sheet) with the upload's known misspellings put right (its "typos":
# {syllable as written: as it should be}); where library-works.json gives the "words" as they should be sung, its
# syllables are joined into those words, as for the songs above.
todo = dict(SONGS)
if REVIEW:
    todo = {wid: SONGS.get(wid) or (WORKS[wid]['title'], WORKS[wid]['by'], WORKS[wid]['tags'], WORKS[wid].get('words'), WORKS[wid].get('typos', {})) for wid in chosen}

def learnt_words(wid):
    """A work's words as all its uploads write them (data/library/converted.json), for a work marked "join": the
    syllables of a word joined by "-" in any upload, so an upload that splits one ("ac quain tance") is joined again."""
    conv = learnt_words.conv = getattr(learnt_words, 'conv', None) or json.load(open(os.path.join(d, 'converted.json')))
    out = set()
    for u in conv.get(wid, []):
        cur = ''
        for line in (u.get('text') or '').split('\n'):
            if not line.startswith('W '):
                continue
            for t in line[2:].split():
                if t in ('_', '-'):
                    continue
                t = re.sub(r"^\d+\.?(?=[A-Za-z’'])", '', t)
                cur += letters(t)
                if not t.endswith('-'):
                    if cur:
                        out.add(cur)
                    cur = ''
    return out

final, problems = [], {}
for wid, (title, by, tags, verse, typos) in todo.items():
    if wid not in chosen:
        continue
    c = chosen[wid]
    vocab = {letters(w) for w in re.findall(r"[A-Za-z'’ë]+", verse or '')}
    if not vocab and REVIEW and WORKS.get(wid, {}).get('join'):
        vocab = learnt_words(wid)
    report = []
    lines = []
    for line in c['text'].split('\n'):
        if re.match(r'^(title|key|time|composer):', line):
            continue
        if wid in VERSE_REPEATS and not REVIEW:
            line = line.replace('{|:}', '').replace('{:|}', '')
        lines.append(unglue(line))
    # A work's "fixes" in library-works.json: [as written, as it should be] in its W rows, where a syllable was put
    # under the wrong part's note (Man of Sorrows' "a", under the altos). Only words: library-check.ts proves it.
    for a, b in (WORKS.get(wid, {}).get('fixes') or []) if REVIEW else []:
        hits = [i for i, l in enumerate(lines) if l.startswith('W ') and a in l]
        if not hits:
            report.append(f'fix not found: {a}')
        for i in hits:
            lines[i] = lines[i].replace(a, b)
    if not vocab and typos:
        def one(t):
            m = re.match(r"^(.*?)([.,;:!?]*-?)$", t)
            return typos.get(m.group(1), m.group(1)) + m.group(2)
        lines = ['W ' + ' '.join(one(t) for t in l[2:].split(' ')) if l.startswith('W ') else l for l in lines]
    # A work marked "rejoin" (the third batch, 5 December 2026): words its upload split without a hyphen ("glo ry,")
    # joined again by the dictionary (library_words.rejoin_rows), each part's rows on their own; words still not
    # words are reported.
    if WORKS.get(wid, {}).get('rejoin'):
        rows, part = {}, None
        for i, line in enumerate(lines):
            m = re.match(r'^([SATB]\d*)\s', line)
            if m:
                part = m.group(1)
            elif line.startswith('W ') and part:
                rows.setdefault(part, []).append(i)
        for ii in rows.values():
            for i, row in zip(ii, rejoin_rows([lines[i][2:] for i in ii], report)):
                lines[i] = 'W  ' + row
    # Each part's W rows (a W row belongs to the part row above it), joined across the lines.
    by_part, part = {}, None
    for i, line in enumerate(lines):
        m = re.match(r'^([SATB])\s', line)
        if m:
            part = m.group(1)
        elif line.startswith('W ') and part:
            by_part.setdefault(part, []).append(i)
    for p, idx in by_part.items():
        if not vocab:
            continue
        fixed = fix_part_rows([lines[i][2:] for i in idx], vocab, typos, report)
        for i, row in zip(idx, fixed):
            lines[i] = 'W  ' + row.replace(',.', ',')
    text = '\n'.join(lines).strip() + '\n'
    if report:
        problems[wid] = sorted(set(report))
    keep = {k: c.get(k) for k in ('upload', 'mxl', 'license', 'lines', 'sheet')}
    final.append({'work': wid, 'title': title, 'composer': by, 'tags': tags, 'doh': KEYS[c['key']], 'time': c['time'], 'parts': c['parts'], 'solfa': text, 'original': c['text'], **keep})
json.dump(final, open(os.path.join(d, 'final-review.json' if REVIEW else 'final.json'), 'w'), indent=1)
print(len(final), 'songs')
for k, v in problems.items():
    print('NOT A WORD OF THE VERSE', k, v)
