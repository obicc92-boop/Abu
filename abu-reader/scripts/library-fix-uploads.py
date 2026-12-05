"""Uploads with a slip that stops them being written exactly, put right in a copy (the PDMX file is left as it is):
data/library/fixed/<work>.mxl, and data/library/candidates.json pointed at it (`"fixed"`: what was done, for the
admin's note). Only bar lengths: no pitch changes, every note's pitch and order kept. Run after library-pick.py and
before library-convert.ts.

    python3 scripts/library-fix-uploads.py

- Worthy Is the Lamb (Handel, Messiah; the owner, 5 December 2026: "more songs from Handel also, like What is the
  Lamb"): its full score's bar 71 (…"for ever and ever") has a whole note and then a quarter rest in every part, five
  beats in 4/4, and its last chord is a breve, eight beats. The rest is taken out and the breve made a whole note.
"""
import json, os, re, zipfile

PDMX = os.environ.get('PDMX_DIR', '/Users/somtoo/Desktop/Somtoo projects/Sonkomusic app/apps/reader/data/pdmx')
here = os.path.dirname(os.path.abspath(__file__))
d = os.path.join(here, '..', 'data', 'library')
out_dir = os.path.join(d, 'fixed')


def measure(xml, num, edit):
    """`edit` applied to bar `num` of every part."""
    def one_part(m):
        body = re.sub(r'(<measure[^>]*number="%s"[^>]*>)(.*?)(</measure>)' % num, lambda b: b.group(1) + edit(b.group(2)) + b.group(3), m.group(2), count=1, flags=re.S)
        return m.group(1) + body + m.group(3)
    return re.sub(r'(<part id="[^"]+">)(.*?)(</part>)', one_part, xml, flags=re.S)


def drop_last_quarter_rest(bar):
    """The quarter rest after a whole note (and, in a part of two voices, the second voice's matching forward)."""
    rests = [m for m in re.finditer(r'\s*<note\b[^>]*>(.*?)</note>', bar, re.S)
             if re.search(r'<rest\b', m.group(1)) and re.search(r'<duration>4</duration>', m.group(1)) and re.search(r'<voice>1</voice>', m.group(1))]
    assert len(rests) == 1, f'{len(rests)} quarter rests'
    bar = bar[: rests[0].start()] + bar[rests[0].end():]
    bar = re.sub(r'<backup>\s*<duration>20</duration>\s*</backup>', '<backup><duration>16</duration></backup>', bar)
    bar = re.sub(r'\s*<forward>\s*<duration>4</duration>\s*</forward>', '', bar)
    return bar


def breve_to_whole(bar):
    bar = bar.replace('<duration>32</duration>', '<duration>16</duration>').replace('<type>breve</type>', '<type>whole</type>')
    return bar


FIXES = {
    'worthy-is-the-lamb': {
        'upload': 'Handel Worthy Is The Lamb from The Messiah (full score)',
        'divisions': '4',
        'edits': [('71', drop_last_quarter_rest), ('159', breve_to_whole)],
        'note': 'Bar 71 had a quarter rest after its whole note in every part (five beats in 4/4): taken out. The last chord, a breve, is written as a whole note.',
    },
}

cand_path = os.path.join(d, 'candidates.json')
cand = json.load(open(cand_path))
os.makedirs(out_dir, exist_ok=True)
for work, fix in FIXES.items():
    ups = [u for u in cand['found'].get(work, []) if u['title'] == fix['upload'] and not u.get('fixed')]
    if not ups:
        continue
    u = ups[0]
    src = zipfile.ZipFile(os.path.join(PDMX, u['mxl']))
    out = os.path.join(out_dir, f'{work}.mxl')
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for name in src.namelist():
            data = src.read(name)
            if name.endswith('.xml') and not name.startswith('META-INF'):
                xml = data.decode('utf8')
                assert all(v == fix['divisions'] for v in re.findall(r'<divisions>(\d+)', xml)), 'divisions'
                before = re.findall(r'<step>(\w)</step>', xml)
                for num, edit in fix['edits']:
                    xml = measure(xml, num, edit)
                # Every pitch kept, in order.
                assert re.findall(r'<step>(\w)</step>', xml) == before, 'pitches changed'
                data = xml.encode('utf8')
            z.writestr(name, data)
    u['original_mxl'] = u['mxl']
    u['mxl'] = os.path.relpath(out, PDMX)
    u['fixed'] = fix['note']
    print('fixed', work, '->', out)
json.dump(cand, open(cand_path, 'w'), indent=1)
