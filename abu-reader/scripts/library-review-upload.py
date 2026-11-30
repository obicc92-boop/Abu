"""Puts the library's songs in the admin's Waiting list to be checked line by line (data/library/final-review.json,
from scripts/library-review.ts and library-finish.py --review). Songs already in the library (data/library/
live-ids.json: id and title) are changed in place, the rest added, all shared by the admin `--by`, waiting
(review 'pending'), each with its original sheet (the PDF MuseScore drew) and a picture of each of its lines
(song_line_sheets). Old Hundredth, which no upload gives whole, is said no to.

Writes data/library/review-upload.sql and data/library/review-files.tsv (R2 key, file, type) for
scripts/library-review-upload.sh.

    python3 scripts/library-review-upload.py --by <profile id>
"""
import json, os, sys, uuid
from datetime import datetime, timezone

here = os.path.dirname(__file__)
d = os.path.join(here, '..', 'data', 'library')
by = sys.argv[sys.argv.index('--by') + 1]
songs = json.load(open(os.path.join(d, 'final-review.json')))
# For a try on the local site: --local (no songs there yet; writes the *-local files) and --only work,work.
LOCAL = '--local' in sys.argv
if '--only' in sys.argv:
    only = sys.argv[sys.argv.index('--only') + 1].split(',')
    songs = [s for s in songs if s['work'] in only]
live = {} if LOCAL else {r['title'].lower(): r['id'] for r in json.load(open(os.path.join(d, 'live-ids.json')))}
suffix = '-local' if LOCAL else ''
now = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
q = lambda s: "'" + str(s).replace("'", "''") + "'"
rand = lambda: uuid.uuid4().hex[:16]

sql, files = [], []
for s in songs:
    sid = live.get(s['title'].lower())
    pdf = f"sheets/{sid or ''}"  # set below once the id is known
    if not sid:
        sid = str(uuid.uuid4())
        sql.append(
            'insert into songs (id, title, composer, doh, time_signature, tags, solfa, shared_by, audience, updated_by, review, created_at, updated_at) '
            f"values ({q(sid)}, {q(s['title'])}, {q(s['composer'])}, {s['doh']}, {q(s['time'])}, {q(json.dumps(s['tags']))}, {q(s['solfa'])}, "
            f"{q(by)}, 'everyone', {q(by)}, 'pending', {q(now)}, {q(now)});"
        )
    else:
        sql.append(
            f"update songs set title = {q(s['title'])}, composer = {q(s['composer'])}, doh = {s['doh']}, time_signature = {q(s['time'])}, "
            f"tags = {q(json.dumps(s['tags']))}, solfa = {q(s['solfa'])}, review = 'pending', review_note = null, reviewed_by = null, reviewed_at = null, "
            f"updated_by = {q(by)}, updated_at = {q(now)} where id = {q(sid)};"
        )
    pdf = f"sheets/{sid}/{rand()}.pdf"
    files.append((pdf, os.path.join(d, s['sheet']), 'application/pdf'))
    sql.append(f"update songs set sheet_key = {q(pdf)}, sheet_type = 'application/pdf' where id = {q(sid)};")
    sql.append(f"delete from song_line_checks where song_id = {q(sid)};")
    sql.append(f"delete from song_line_sheets where song_id = {q(sid)};")
    for ln in s['lines']:
        key = f"lines/{sid}/{ln['line']}-{rand()}.png"
        files.append((key, os.path.join(d, ln['file']), 'image/png'))
        sql.append(
            f"insert into song_line_sheets (song_id, line, sheet_key, width, height) values ({q(sid)}, {ln['line']}, {q(key)}, {ln['width']}, {ln['height']});"
        )

old = live.get('praise god, from whom all blessings flow (old hundredth)')
if old:
    sql.append(
        f"update songs set review = 'declined', review_note = {q('Left out: every upload of this hymn loses notes in a part.')}, "
        f"reviewed_by = {q(by)}, reviewed_at = {q(now)} where id = {q(old)};"
    )

open(os.path.join(d, f'review-upload{suffix}.sql'), 'w').write('\n'.join(sql) + '\n')
open(os.path.join(d, f'review-files{suffix}.tsv'), 'w').write(''.join(f'{k}\t{f}\t{t}\n' for k, f, t in files))
print(len(songs), 'songs,', len(files), 'files,', len(sql), 'statements')
