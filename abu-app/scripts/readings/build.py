"""
Builds public/liturgy/readings.json, the Mass readings' references for every day the Church's calendar
(src/liturgy/calendar.ts) names, from the Tamil Catholic Lectionary's list of references
(github.com/jayarathina/Tamil-Catholic-Lectionary, MySQL/liturgy_lectionary_table_readings__list.sql, released into
the public domain under the Unlicense). Only the references are taken, with the Tamil book names put into English;
the texts of the readings are copyrighted translations and aren't used.

    python3 -I scripts/readings/build.py <readings__list.sql> <saints' names json> > public/liturgy/readings.json

The saints' names come from src/liturgy/saints.ts (see README.md here). Prints what it couldn't place to stderr.
"""
import json
import re
import sys
import unicodedata

BOOKS = {
    'தொநூ': 'Genesis', 'விப': 'Exodus', 'லேவி': 'Leviticus', 'எண்': 'Numbers', 'இச': 'Deuteronomy', 'யோசு': 'Joshua',
    'நீத': 'Judges', 'ரூத்': 'Ruth', '1சாமு': '1 Samuel', '2சாமு': '2 Samuel', '1அர': '1 Kings', '2அர': '2 Kings',
    '1குறி': '1 Chronicles', '2குறி': '2 Chronicles', 'எஸ்ரா': 'Ezra', 'நெகே': 'Nehemiah', 'எஸ்': 'Esther', 'யோபு': 'Job',
    'திபா': 'Psalm', 'நீமொ': 'Proverbs', 'சஉ': 'Ecclesiastes', 'இபா': 'Song of Songs', 'எசா': 'Isaiah', 'எரே': 'Jeremiah',
    'புல': 'Lamentations', 'எசே': 'Ezekiel', 'தானி': 'Daniel', 'ஓசே': 'Hosea', 'யோவே': 'Joel', 'ஆமோ': 'Amos',
    'ஒப': 'Obadiah', 'யோனா': 'Jonah', 'மீக்': 'Micah', 'நாகூ': 'Nahum', 'அப': 'Habakkuk', 'செப்': 'Zephaniah',
    'ஆகா': 'Haggai', 'செக்': 'Zechariah', 'மலா': 'Malachi', 'தோபி': 'Tobit', 'யூதி': 'Judith', 'எஸ் (கி)': 'Esther',
    'எஸ்(கி)': 'Esther', 'சாஞா': 'Wisdom', 'சீஞா': 'Sirach', 'பாரூ': 'Baruch', 'தானி (இ)': 'Daniel', 'தானி(இ)': 'Daniel',
    '1மக்': '1 Maccabees', '2மக்': '2 Maccabees', 'மத்': 'Matthew', 'மாற்': 'Mark', 'லூக்': 'Luke', 'யோவா': 'John',
    'திப': 'Acts', 'உரோ': 'Romans', '1கொரி': '1 Corinthians', '2கொரி': '2 Corinthians', 'கலா': 'Galatians',
    'எபே': 'Ephesians', 'பிலி': 'Philippians', 'கொலோ': 'Colossians', '1தெச': '1 Thessalonians',
    '2தெச': '2 Thessalonians', '1திமொ': '1 Timothy', '2திமொ': '2 Timothy', 'தீத்': 'Titus', 'பில': 'Philemon',
    'எபி': 'Hebrews', 'யாக்': 'James', '1பேது': '1 Peter', '2பேது': '2 Peter', '1யோவா': '1 John', '2யோவா': '2 John',
    '3யோவா': '3 John', 'யூதா': 'Jude', 'திவெ': 'Revelation',
}
BY_LENGTH = sorted(BOOKS, key=len, reverse=True)
SEE = 'காண்க'  # "see": the acclamation is from, or like, the verse
SEQUENCES = {'Victimae': 'Victimae paschali laudes', 'VeniSancteSpiritus': 'Veni, Sancte Spiritus', 'LaudaSion': 'Lauda Sion', 'StabatMater': 'Stabat Mater'}
COMMONS = {'_Martyr': 'martyrs', '_Virgin': 'virgins', '_Pastor': 'pastors', '_Doctor': 'doctors of the Church', '_Saint': 'holy men and women', '_Mary': 'the Blessed Virgin Mary', '_Church': 'the dedication of a church'}
DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
WEEKDAY = {'Sun': 'sun', 'Mon': 'mon', 'Tue': 'tue', 'Wed': 'wed', 'Thu': 'thu', 'Fri': 'fri', 'Sat': 'sat'}


def reference(text):
    """'எசா63:16b-17;64:1,3b-8' as 'Isaiah 63:16b-17; 64:1, 3b-8', or None if it isn't a Bible reference."""
    out, book = [], None
    for part in text.split(';'):
        part = part.strip()
        see = SEE in part
        part = part.replace(SEE, '').strip()
        found = next((b for b in BY_LENGTH if part.startswith(b)), None)
        if found:
            book, part = BOOKS[found], part[len(found):].strip(' :')
        elif not (book and re.match(r'^\d', part)):
            return None
        if not re.match(r'^\d+(:\d|$)', part):
            return None
        verses = re.sub(r'\s*[,.]\s*', ', ', part)
        out.append(('cf. ' if see and not out else '') + (f'{book} {verses}' if not out or found else verses))
    return '; '.join(out)


def slug(s):
    s = unicodedata.normalize('NFD', s)
    s = re.sub(r"[̀-ͯ’']", '', s).lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')


def key_for(did):
    """The calendar's key (and the year it's for: A, B, C, I or II) for one of the list's days."""
    m = re.match(r'^([AELO])W(\d\d)-(\d)(Sun|Mon|Tue|Wed|Thu|Fri|Sat)(?: ([ABC12]))?$', did)
    if m:
        season, week, day, year = m.group(1), int(m.group(2)), WEEKDAY[m.group(4)], m.group(5)
        year = {'1': 'I', '2': 'II'}.get(year, year)
        if day == 'sun':
            key = {'A': f'advent-{week}', 'L': 'palm-sunday' if week == 6 else f'lent-{week}', 'E': 'easter' if week == 1 else f'easter-{week}', 'O': 'christ-the-king' if week == 34 else f'ordinary-{week}'}[season]
        elif season == 'L' and week == 0:
            key = 'ash-wednesday' if day == 'wed' else f'lent-0-{day}'
        elif season == 'L' and week == 6:
            key = {'thu': 'holy-thursday', 'fri': 'good-friday', 'sat': 'easter-vigil'}.get(day, f'holy-{day}')
        else:
            key = f"{ {'A': 'advent', 'L': 'lent', 'E': 'easter', 'O': 'ordinary'}[season] }-{week}-{day}"
        return key, year
    m = re.match(r'^(?:AW05|CW01|CW02)-(Dec|Jan)(\d+)$', did)
    if m:
        return (f'advent-dec-{m.group(2)}' if m.group(1) == 'Dec' and int(m.group(2)) < 25 else f'christmas-{m.group(1).lower()}-{m.group(2)}'), None
    m = re.match(r'^CW03-Day(\d)$', did)
    if m:
        return f'epiphany-{DAYS[int(m.group(1))]}', None
    fixed = {
        'CW01-HolyFamily': 'holy-family', 'CW02-0Sun': 'christmas-2', 'CW03-Epiphany': 'epiphany', 'CW04-Baptism': 'baptism-of-the-lord',
        'EW07-Ascension': 'ascension', 'EW08-Pentecost': 'pentecost', 'EW08-Pentecost - Vigil': 'pentecost~vigil',
        'OW00-Trinity': 'trinity', 'OW00-CorpusChristi': 'corpus-christi', 'OW00-SacredHeart': 'sacred-heart',
        'OW00-ImmaculateHeart': 'immaculate-heart', 'OW00-MaryMotherofChurch': 'mary-mother-of-the-church',
        'LW06-4Thu~Chrism': 'chrism-mass', 'LW06-6Sat': 'easter-vigil',
        'Nativity of the Lord 1': 'christmas~vigil', 'Nativity of the Lord 2': 'christmas~night', 'Nativity of the Lord 3': 'christmas~dawn', 'Nativity of the Lord 4': 'christmas',
        'Blessed Virgin Mary, the Mother of God': 'mary-mother-of-god', 'All Souls': 'all-souls', 'All Souls A': 'all-souls',
    }
    m = re.match(r'^(.*?)(?: ([ABC]))?$', did)
    if m.group(1) in fixed:
        return fixed[m.group(1)], m.group(2)
    return None, None


# Saints the list names differently from saints.ts, by the list's name (before the comma).
SAINT_NAMES = {
    'Saint Andrew the Apostle': 'saint-andrew',
    'Saint Thomas the Apostle': 'saint-thomas',
    'Saint Joseph Husband of the Blessed Virgin Mary': 'saint-joseph',
    'Birth of Saint John the Baptist': 'the-nativity-of-saint-john-the-baptist',
    'Birth of the Blessed Virgin Mary': 'the-nativity-of-the-blessed-virgin-mary',
    'The Beheading of Saint John the Baptist': 'the-passion-of-saint-john-the-baptist',
    'Dedication of the Lateran basilica': 'the-dedication-of-the-lateran-basilica',
    'Dedication of the basilicas of Saints Peter and Paul': 'the-dedication-of-the-basilicas-of-saint-peter-and-saint-paul',
    'Dedication of the Basilica of Saint Mary Major': 'the-dedication-of-the-basilica-of-saint-mary-major',
    'Guardian Angels': 'the-holy-guardian-angels',
    'Holy Name of the Blessed Virgin Mary': 'the-most-holy-name-of-mary',
    'Queenship of Blessed Virgin Mary': 'the-queenship-of-the-blessed-virgin-mary',
    'First Martyrs of the Church of Rome': 'the-first-martyrs-of-the-holy-roman-church',
    'Seven Holy Founders of the Servite Order': 'the-seven-holy-founders-of-the-servite-order',
    'Holy Innocents': 'the-holy-innocents',
    'Chair of Saint Peter': 'the-chair-of-saint-peter',
    'Saint Pio of Pietrelcina (Padre Pio)': 'saint-pius-of-pietrelcina-padre-pio',
    'Saint Teresa Benedicta of the Cross (Edith Stein)': 'saint-teresa-benedicta-of-the-cross',
    'Saint Stephen': 'saint-stephen',
    'Saint John': 'saint-john',
    'Saint Sharbel Makhluf': 'saint-sharbel-makhluf',
    'Saints Jean de Brébeuf': 'saint-john-de-brebeuf-saint-isaac-jogues-and-companions',
    'Saint Andrew Kim Taegon': 'saint-andrew-kim-tae-gon-saint-paul-chong-ha-sang-and-companions',
    'Saint Christopher Magallanes': 'saint-christopher-magallanes-and-companions',
    'Saint Sixtus II': 'saint-sixtus-ii-and-companions',
    'Saint Denis': 'saint-denis-and-companions',
    'Saint Augustine Zhao Rong': 'saint-augustine-zhao-rong-and-companions',
    'Saint Andrew Dung-Lac': 'saint-andrew-dung-lac-and-companions',
    'Saints Lawrence Ruiz and companions': 'saint-lawrence-ruiz-and-companions',
    'Saints Charles Lwanga and companions': 'saint-charles-lwanga-and-companions',
    'Saints Paul Miki and companions': 'saint-paul-miki-and-companions',
    'IN Saint Teresa of Calcutta': 'saint-teresa-of-calcutta',
    'Saint Alphonsus Maria de Liguori': 'saint-alphonsus-liguori',
    'Saint Andrew Dung-Lac and his companions': 'saint-andrew-dung-lac-and-companions',
    'Saint Anselm of Canterbury': 'saint-anselm',
    'Saint Anthony of Egypt': 'saint-anthony',
    'Saint Augustine (Austin) of Canterbury': 'saint-augustine-of-canterbury',
    'Saint Augustine of Hippo': 'saint-augustine',
    'Saint Barnabas the Apostle': 'saint-barnabas',
    'Saint Bartholomew the Apostle': 'saint-bartholomew',
    'Saint Bernard of Clairvaux': 'saint-bernard',
    'Saint Birgitta': 'saint-bridget',
    'Saint Blase': 'saint-blaise',
    'Saint Gertrude the Great': 'saint-gertrude',
    'Saint Hilary of Poitiers': 'saint-hilary',
    'Saint Jean Vianney (the Curé of Ars)': 'saint-john-vianney',
    'Saint John the Apostle and evangelist': 'saint-john',
    'Saint Joseph of Calasanz': 'saint-joseph-calasanz',
    'Saint Juan Diego': 'saint-juan-diego-cuauhtlatoatzin',
    'Saint Justin Martyr': 'saint-justin',
    'Saint Louis Grignon de Montfort': 'saint-louis-grignion-de-montfort',
    'Saint Lucy of Syracuse': 'saint-lucy',
    'Saint Luke the Evangelist': 'saint-luke',
    'Saint Maria Faustina Kowalska': 'saint-faustina-kowalska',
    'Saint Mark the Evangelist': 'saint-mark',
    'Saint Matthew the Evangelist': 'saint-matthew',
    'Saint Matthias the Apostle': 'saint-matthias',
    'Saint Maximilian Mary Kolbe': 'saint-maximilian-kolbe',
    'Saints Cornelius': 'saint-cornelius-and-saint-cyprian',
    'Saints Cyril': 'saint-cyril-monk-and-saint-methodius',
    'Saints John Fisher': 'saint-john-fisher-and-saint-thomas-more',
    'Saints Martha': 'saint-martha-saint-mary-and-saint-lazarus',
    'Saints Michael': 'saint-michael-saint-gabriel-and-saint-raphael',
    'Saints Pontian': 'saint-pontian-and-saint-hippolytus',
}

# Days the list doesn't have (Nigeria's and Africa's own, and saints added since): their Mass is from a Common.
OWN_COMMONS = {
    'our-lady-queen-of-nigeria': 'the Blessed Virgin Mary', 'our-lady-mother-of-africa': 'the Blessed Virgin Mary',
    'our-lady-help-of-christians': 'the Blessed Virgin Mary', 'blessed-cyprian-michael-iwene-tansi': 'pastors',
    'all-saints-of-africa': 'holy men and women', 'saint-john-henry-newman': 'pastors or doctors of the Church',
    'saint-adrian-of-canterbury': 'holy men and women', 'saint-alexander-of-alexandria': 'pastors',
    'saint-benedict-the-moor': 'holy men and women', 'saint-zeno-of-verona': 'pastors', 'saint-marcellinus-of-embrun': 'pastors',
    'saint-onuphrius': 'holy men and women', 'saint-victor-i': 'martyrs or pastors', 'saint-justin-de-jacobis': 'pastors',
    'blessed-isidore-bakanja': 'martyrs', 'blessed-victoria-rasoamanarivo': 'holy men and women', 'saint-maurice-and-companions': 'martyrs',
    'saint-daniele-comboni': 'pastors', 'blessed-daudi-okelo-and-blessed-jildo-irwa': 'martyrs',
    'blessed-marie-clementine-anuarite-nengapeta': 'virgins or martyrs',
}

PART = {0: 'Proc', 1: 'R1', 2: 'Ps', 3: 'R2', 4: 'Seq', 5: 'Acc', 6: 'Gos', 9: 'Common'}
ORDER = ['Proc', 'R1', 'Ps', 'R2', 'Seq', 'Acc', 'Gos', 'Common']


def saint_key(did, keys):
    """The saints.ts key for a saint's day in the list ('Saint Agnes, virgin and martyr'), or None."""
    name = did.split(',')[0].strip()
    name = re.sub(r' - Vigil$', '', name)
    if name in SAINT_NAMES:
        return SAINT_NAMES[name]
    plain = re.sub(r'^IN ', '', name)
    for candidate in [plain, 'The ' + plain, re.sub(r'^Saints (\w[\w ]*?) and (\w)', r'Saint \1 and Saint \2', plain), plain.replace('Saints ', 'Saint ')]:
        if slug(candidate) in keys:
            return slug(candidate)
    return None


def main():
    sql = open(sys.argv[1], encoding='utf-8').read()
    keys = {slug(name) for name in json.load(open(sys.argv[2], encoding='utf-8'))}
    rows = re.findall(r"\('([^']*)', ([\d.]+), '([^']*)'\)", sql)
    out, missing = {}, []
    for did, t, ref in rows:
        if did.startswith('_'):
            continue  # the Commons themselves: only named, not listed
        key, year = key_for(did)
        if key is None:
            # A saint's day, by name; the Transfiguration's Gospel changes with the Sunday year.
            m = re.match(r'^(.*?)(?: ([ABC]))?$', did)
            key, year = saint_key(m.group(1), keys), m.group(2)
            if key and did.endswith(' - Vigil'):
                key += '~vigil'
        if key is None:
            missing.append(did)
            continue
        part_no = int(float(t))
        part = PART.get(part_no)
        if part is None:
            continue
        sub = t.split('.')[1] if '.' in t else ''
        if part == 'Common':
            names = [COMMONS.get(re.sub(r'~\d+$', '', x.strip())) for x in ref.split(' or ')]
            text = ' or '.join(dict.fromkeys(n for n in names if n))
            if not text:
                continue
        elif part == 'Seq':
            text = SEQUENCES.get(ref)
            if not text:
                continue
        else:
            text = reference(ref)
            if text is None:
                continue  # an acclamation or a cross-reference given by name
        # The Easter Vigil's readings follow one another (1.1, 1.2...); elsewhere 1.1 and 1.2 are a choice.
        if key == 'easter-vigil' and part in ('R1', 'Ps') and sub:
            part = f"{'V' if part == 'R1' else 'VP'}{sub[0]}"
        entry = out.setdefault(f'{key}|{year}' if year else key, {})
        entry.setdefault(part, []).append((t, text))
    for key, common in OWN_COMMONS.items():
        out.setdefault(key, {}).setdefault('Common', [('9', common)])
    result = {}
    for k in sorted(out):
        parts = out[k]
        def rank(p):
            m = re.match(r'^V(P?)(\d)$', p)
            return (0, int(m.group(2)), 1 if m.group(1) else 0) if m else (1, ORDER.index(p), 0)
        result[k] = [[p, *dict.fromkeys(text for _, text in sorted(parts[p], key=lambda x: float(x[0])))] for p in sorted(parts, key=rank)]
    print(f'{len(result)} days; not placed: {len(set(missing))}', file=sys.stderr)
    for m in sorted(set(missing)):
        print('  not placed:', m, file=sys.stderr)
    json.dump({'source': 'References from the Tamil Catholic Lectionary (github.com/jayarathina/Tamil-Catholic-Lectionary), public domain.', 'days': result}, sys.stdout, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()
