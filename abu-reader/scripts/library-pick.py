"""Finds PDMX uploads of well-known works that are out of copyright (scripts/library-works.json: the words and the
music both by people long dead, or traditional), for SolfaScores' starting library. PDMX's own licence (public
domain or CC0) covers the upload; the list covers the work. Writes data/library/candidates.json.

    python3 scripts/library-pick.py
"""
import csv, json, os, re

PDMX = os.environ.get('PDMX_DIR', '/Users/somtoo/Desktop/Somtoo projects/Sonkomusic app/apps/reader/data/pdmx')
here = os.path.dirname(__file__)
works = json.load(open(os.path.join(here, 'library-works.json')))
for w in works:
    w['rx'] = re.compile(w['re'], re.I)
    w['crx'] = re.compile(w['composer'], re.I) if w.get('composer') else None
csv.field_size_limit(10**8)
found = {w['id']: [] for w in works}
with open(os.path.join(PDMX, 'PDMX.csv'), newline='') as f:
    for r in csv.DictReader(f):
        if r['subset:no_license_conflict'] != 'True':
            continue
        names = [r['title'].strip(), r['song_name'].strip()]
        who = ' '.join([r['composer_name'], r['artist_name'], r['title']])
        for w in works:
            if any(w['rx'].search(n) for n in names if n) and (not w['crx'] or w['crx'].search(who)):
                found[w['id']].append({k: r[k] for k in ('mxl', 'title', 'composer_name', 'license', 'has_lyrics', 'n_views', 'rating', 'n_tracks', 'song_length.bars', 'is_best_unique_arrangement', 'tags', 'genres')})
                break
out = os.path.join(here, '..', 'data', 'library')
os.makedirs(out, exist_ok=True)
json.dump({'works': [{k: v for k, v in w.items() if k not in ('rx', 'crx')} for w in works], 'found': found}, open(os.path.join(out, 'candidates.json'), 'w'), indent=1)
for w in works:
    print(f"{len(found[w['id']]):4d}  {w['title']}")
print(sum(len(v) for v in found.values()), 'uploads')
