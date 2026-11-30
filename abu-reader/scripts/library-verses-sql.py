"""The library songs' verses after the first, as the standard hymnal texts print them, for the songs waiting for an
admin (the owner, 30 November 2026: "the extra hymn verses should go under the songs… everything should be checked by
the admin before they go live"). The texts: data/library/hymn-texts.json ({ work: { stanzas, sources, ... } }, copied
from published sources and checked against a second one). Each song's text (data/library/songs-now.json: id, title,
solfa as they are in the database) gets a [Verses] block: a "#" line naming the sources (for the admin; never shown to
singers), then stanzas 2 on, a paragraph each. Writes data/library/verses.sql.

    python3 scripts/library-verses-sql.py
"""
import json, os, re
from urllib.parse import urlparse

here = os.path.dirname(__file__)
d = os.path.join(here, '..', 'data', 'library')
texts = json.load(open(os.path.join(d, 'hymn-texts.json')))
works = {s['title'].lower(): s['work'] for s in json.load(open(os.path.join(d, 'final-review.json')))}
now = json.load(open(os.path.join(d, 'songs-now.json')))
q = lambda s: "'" + s.replace("'", "''") + "'"


def without_verses(solfa):
    """The song's text with any [Verses] block it has taken off (to the next section, or the end)."""
    out, skipping = [], False
    for line in solfa.split('\n'):
        if re.match(r'^\s*\[verses\]\s*$', line, re.I):
            skipping = True
            continue
        if skipping and re.match(r'^\s*\[.+\]\s*$', line):
            skipping = False
        if not skipping:
            out.append(line)
    return '\n'.join(out).rstrip() + '\n'


sql, report, checked = [], [], []
for song in now:
    work = works.get(song['title'].lower())
    t = texts.get(work or '')
    if not t or len(t['stanzas']) < 2:
        report.append(f"-    {song['title']}")
        continue
    host = lambda u: urlparse(u).netloc.replace('www.', '')
    sources = [host(u) for u in t['sources'] if u]
    note = t.get('note') or f"# Verses 2–{len(t['stanzas'])}: as {sources[0]} prints them" + (f", checked against {sources[1]}." if len(sources) > 1 else '.')
    block = ['[Verses]', note]
    for stanza in t['stanzas'][1:]:
        block += [l.strip() for l in stanza if l.strip()] + ['']
    text = without_verses(song['solfa']) + '\n' + '\n'.join(block).rstrip() + '\n'
    checked.append({'id': song['id'], 'title': song['title'], 'before': song['solfa'], 'after': text, 'verses': len(t['stanzas']) - 1})
    sql.append(f"update songs set solfa = {q(text)}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where id = {q(song['id'])} and review = 'pending';")
    report.append(f"+{len(t['stanzas']) - 1:<3} {song['title']}  ({', '.join(sources)})")
open(os.path.join(d, 'verses.sql'), 'w').write('\n'.join(sql) + '\n')
json.dump(checked, open(os.path.join(d, 'verses-check.json'), 'w'))
print('\n'.join(report))
print(len(sql), 'songs get verses')
