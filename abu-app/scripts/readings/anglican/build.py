"""
Builds public/liturgy/anglican.json: the Holy Communion readings of the Church of Nigeria (Anglican Communion)'s
Sundays, holy days and other days whose readings are the same every year, by the day's key in
src/liturgy/anglican.ts. From the Church of Nigeria's lectionaries for 2019 and 2020 (PDFs shared by its parishes),
read by items.mjs, parse.py and dated.py here, with each day's key from anglicanDay (keys.json):

    python3 -I build.py dated-2019.jsonl dated-2020.jsonl keys.json > ../../../public/liturgy/anglican.json

A Sunday's or holy day's readings are the same in both years, so either year's will do: the newer year's is taken, part
by part, mending the older one's misprints (FIXES where the newer has one). Of the weekdays, only Holy Week's, Easter
Week's, the Rogation Days' and Christmas Eve's are the same every year: other weekdays' change from year to year, as do
the Ember Days' and Morning and Evening Prayer's, so they aren't here.
"""
import json
import re
import sys

OT = {'Gen': 'Genesis', 'Exod': 'Exodus', 'Ex': 'Exodus', 'Lev': 'Leviticus', 'Num': 'Numbers', 'Deut': 'Deuteronomy', 'Josh': 'Joshua', 'Joshua': 'Joshua',
      'Judg': 'Judges', 'Ruth': 'Ruth', '1Sam': '1 Samuel', '2Sam': '2 Samuel', '1Kings': '1 Kings', '2Kings': '2 Kings', '1Chron': '1 Chronicles',
      '2Chron': '2 Chronicles', 'Ezra': 'Ezra', 'Neh': 'Nehemiah', 'Nehemiah': 'Nehemiah', 'Esth': 'Esther', 'Job': 'Job', 'Prov': 'Proverbs',
      'Eccl': 'Ecclesiastes', 'Song': 'Song of Songs', 'Isa': 'Isaiah', 'Is': 'Isaiah', 'Jer': 'Jeremiah', 'Lam': 'Lamentations', 'Ezek': 'Ezekiel',
      'Dan': 'Daniel', 'Hos': 'Hosea', 'Hosea': 'Hosea', 'Joel': 'Joel', 'Amos': 'Amos', 'Obad': 'Obadiah', 'Jonah': 'Jonah', 'Mic': 'Micah',
      'Micah': 'Micah', 'Nah': 'Nahum', 'Hab': 'Habakkuk', 'Zeph': 'Zephaniah', 'Hag': 'Haggai', 'Haggai': 'Haggai', 'Zech': 'Zechariah',
      'Mal': 'Malachi', 'Wisdom': 'Wisdom', 'Wisd': 'Wisdom', 'Ecclus': 'Ecclesiasticus', 'Sir': 'Ecclesiasticus', 'Bar': 'Baruch', 'Tob': 'Tobit'}
GOSPELS = {'Matt': 'Matthew', 'Mat': 'Matthew', 'Mt': 'Matthew', 'Mark': 'Mark', 'Mk': 'Mark', 'Luke': 'Luke', 'Lk': 'Luke', 'John': 'John', 'Jn': 'John'}
NT = {'Acts': 'Acts', 'Act': 'Acts', 'Rom': 'Romans', '1Cor': '1 Corinthians', '2Cor': '2 Corinthians', 'Gal': 'Galatians', 'Eph': 'Ephesians',
      'Phil': 'Philippians', 'Col': 'Colossians', '1Thess': '1 Thessalonians', '2Thess': '2 Thessalonians', '1Tim': '1 Timothy',
      '2Tim': '2 Timothy', 'Titus': 'Titus', 'Tit': 'Titus', 'Philemon': 'Philemon', 'Philem': 'Philemon', 'Heb': 'Hebrews', 'James': 'James',
      'Jas': 'James', '1Pet': '1 Peter', '2Pet': '2 Peter', '1John': '1 John', '2John': '2 John', '3John': '3 John', 'Jude': 'Jude', 'Rev': 'Revelation'}
CANTICLES = {'anthem': 'The Easter Anthem', 'easteranthem': 'The Easter Anthem', 'tedeumii': 'Te Deum (Part II)', 'tedeumpartii': 'Te Deum (Part II)', 'magnificat': 'The Magnificat'}

# Where the newer year's reading is itself a slip. Saint Thomas was printed a day late in 2019, under 4 July, and
# 2020's line lost its psalm, so its readings are 2019's 4 July line; Good Friday's Gospel is 2020's "John 18:1-19,37",
# written out. Elsewhere the newer year's reading is taken, which mends 2019's slips (Lent III's "Genesis 115:1-7").
FIXES = {
    'st-thomas': {'Ps': ['Psalm 126'], 'R1': ['Job 42'], 'R2': ['Hebrews 10:35-11:1'], 'Gos': ['John 20:24-29']},
    'good-friday': {'Gos': ['John 18:1-19:37']},
}


def split_book(item):
    """'1Cor.15:12-19' as ('1Cor', '15:12-19')."""
    s = item.replace(' ', '')
    s = re.sub(r'^I(?=(Cor|Thess|Tim|Pet|John|Sam|Kings|Chron))', '1', s)
    m = re.match(r'^([1-3]?[A-Za-z]+)\.?(.*)$', s)
    return (m.group(1), m.group(2)) if m else (None, s)


def verses(v):
    v = v.replace('.', ':', 1) if re.match(r'^\d+\.\d', v) else v
    v = re.sub(r'-(\d+)\.(\d+)', r'-\1:\2', v)  # "15.26-16.4": to chapter 16, verse 4
    v = re.sub(r'^(\d+);(\d+-)', r'\1:\2', v)  # "4;13-18", a semicolon for a colon
    v = re.sub(r'(?<=\d)\.(?=\d)', ', ', v)
    v = v.replace(',', ', ').replace(';', '; ').replace('&', ' & ')
    return re.sub(r'\s+', ' ', v).strip().rstrip(';,').strip()


def classify(items):
    """A day's Holy Communion column as {Ps, R1, R2, Gos}: each a list of choices."""
    joined = []
    for x in items:
        x = x.replace(' ', '')
        if joined and (joined[-1].endswith(('-', ',', ';', 'or')) or re.match(r'^(\d+([:\-,.;]|$)|end|\()', x)):
            joined[-1] += x
        else:
            joined.append(x)
    out = {}
    for item in joined:
        for alt in re.split(r'or(?=[1-3]?[A-Z])', item):
            alt = re.sub(r'(White|Gold|Green|Red|Violet)(/\w*)?$', '', alt.strip())  # the colour column run into it
            low = re.sub(r'[^a-z]', '', alt.lower())
            if 'Gos' in out:
                break  # anything after the Gospel belongs to the next day's line
            if low in CANTICLES:
                out.setdefault('Ps', []).append(CANTICLES[low])
                continue
            if re.match(r'^(Ps|Psalm)', alt):
                v = re.sub(r'^(Ps|Psalm)\.?', '', alt)
                if 'magnificat' in v.lower():
                    out.setdefault('Ps', []).extend([f"Psalm {verses(v.lower().split('or')[0])}", 'The Magnificat'])
                else:
                    out.setdefault('Ps', []).append(f'Psalm {verses(v)}')
                continue
            book, v = split_book(alt)
            if book in GOSPELS:
                out.setdefault('Gos', []).append(f'{GOSPELS[book]} {verses(v)}')
            elif book in OT:
                out.setdefault('R1', []).append(f'{OT[book]} {verses(v)}')
            elif book in NT:
                out.setdefault('R2', []).append(f'{NT[book]} {verses(v)}')
    return out


def main():
    keys = json.load(open(sys.argv[3]))
    years = []
    for path in sys.argv[1:3]:
        by = {}
        for line in open(path):
            r = json.loads(line)
            k = keys[r['iso']]
            by[k['key']] = (classify(r['HC']), k)
        years.append(by)
    result, skipped = {}, []
    for key in sorted(set(years[0]) | set(years[1])):
        found = [y[key] for y in years if key in y]
        # Weekdays' readings change from year to year, except Holy Week's, Easter Week's, the Rogation Days' and
        # Christmas Eve's; and a day whose two years read different Gospels isn't one fixed by its name either
        # (Independence Day, New Year's Eve).
        if found[0][1]['rank'] == 'weekday' and not re.match(r'^(holy-|easter-week-|rogation-|christmas-eve$)', key):
            continue
        readings = [f[0] for f in found]
        chapters = {re.sub(r':.*', '', r['Gos'][0]) for r in readings if r.get('Gos')}
        if len(chapters) > 1 and key not in FIXES:
            skipped.append(key)
            continue
        merged = {}
        for part in ('Ps', 'R1', 'R2', 'Gos'):
            choices = [r.get(part) for r in readings if r.get(part)]
            if choices:
                merged[part] = choices[-1]  # the newer year's, where both have it
        merged.update(FIXES.get(key, {}))
        if not merged.get('Gos'):
            skipped.append(key)
            continue
        result[key] = [[part, *merged[part]] for part in ('Ps', 'R1', 'R2', 'Gos') if part in merged]
    print(f'{len(result)} days; left out (no Gospel, or a different one each year): {skipped}', file=sys.stderr)
    json.dump({'source': 'The Church of Nigeria (Anglican Communion) lectionaries for 2019 and 2020.', 'days': result}, sys.stdout, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
