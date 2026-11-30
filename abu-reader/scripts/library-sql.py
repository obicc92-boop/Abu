"""SQL to put data/library/final.json in the library, live for everyone, shared by an admin (`--by <profile id>`).
Writes data/library/insert.sql. Songs already in the library with the same title are left alone.

    python3 scripts/library-sql.py --by <profile id>
"""
import json, os, sys, uuid
from datetime import datetime, timezone

here = os.path.dirname(__file__)
by = sys.argv[sys.argv.index('--by') + 1]
songs = json.load(open(os.path.join(here, '..', 'data', 'library', 'final.json')))
now = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
q = lambda s: "'" + s.replace("'", "''") + "'"
lines = []
for s in songs:
    lines.append(
        'insert into songs (id, title, composer, doh, time_signature, tags, solfa, shared_by, audience, updated_by, review, reviewed_by, reviewed_at, created_at, updated_at) '
        f"select {q(str(uuid.uuid4()))}, {q(s['title'])}, {q(s['composer'])}, {s['doh']}, {q(s['time'])}, {q(json.dumps(s['tags']))}, {q(s['solfa'])}, "
        f"{q(by)}, 'everyone', {q(by)}, 'approved', {q(by)}, {q(now)}, {q(now)}, {q(now)} "
        f"where not exists (select 1 from songs where lower(title) = lower({q(s['title'])}));"
    )
out = os.path.join(here, '..', 'data', 'library', 'insert.sql')
open(out, 'w').write('\n'.join(lines) + '\n')
print(len(lines), 'songs ->', out)
