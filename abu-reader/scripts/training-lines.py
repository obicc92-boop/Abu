"""Gathers the lines an admin has checked, for training SolfaScores' own readers (the owner, 30 November 2026: songs
checked on the site should teach the reader, "automatically in the app"). Every line of a song live for everyone that
has a picture of its sheet's line (song_line_sheets: a scanned song's lines, put as it was saved, or a library score's)
and an admin's "Looks right" on its text as the song has it now (song_line_checks), is a picture and its sol-fa that a
person confirmed.

Downloads the new ones from the live site (the SHEETS bucket) into data/training/lines/<kind>/ and writes
data/training/lines.jsonl, one line each: image, text (the line's rows: S/A/T/B notes and W words), kind (hand, typed,
staff or engraved), song, line, title, checked_at. Run it before retraining; it only fetches pictures it hasn't got.
The retraining itself stays as before (abu-reader/README.md), each new model kept only if it reads better.

    cd abu-api && python3 ../abu-reader/scripts/training-lines.py
"""
import json, os, subprocess

here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, '..', 'data', 'training')
SQL = """select l.song_id, l.line, l.sheet_key, coalesce(l.kind, 'engraved') as kind, c.text, c.checked_at, s.title
  from song_line_sheets l join songs s on s.id = l.song_id
  join song_line_checks c on c.song_id = l.song_id and c.line = l.line
  where s.audience = 'everyone' and s.review = 'approved' and instr(s.solfa, c.text) > 0
  order by c.checked_at"""

raw = subprocess.run(['npx', 'wrangler', 'd1', 'execute', 'abu', '--remote', '--json', '--command', SQL], capture_output=True, text=True, check=True).stdout
rows = json.loads(raw[raw.index('['):])[0]['results']
records, fetched = [], 0
for r in rows:
    ext = r['sheet_key'].rsplit('.', 1)[-1]
    rel = os.path.join('lines', r['kind'], f"{r['song_id']}-{r['line']}.{ext}")
    path = os.path.join(out, rel)
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        subprocess.run(['npx', 'wrangler', 'r2', 'object', 'get', f"abu-sheets/{r['sheet_key']}", '--file', path, '--remote'], capture_output=True, check=True)
        fetched += 1
    records.append({'image': rel, 'text': r['text'], 'kind': r['kind'], 'song': r['song_id'], 'line': r['line'], 'title': r['title'], 'checked_at': r['checked_at']})
os.makedirs(out, exist_ok=True)
with open(os.path.join(out, 'lines.jsonl'), 'w') as f:
    for rec in records:
        f.write(json.dumps(rec, ensure_ascii=False) + '\n')
kinds = {}
for rec in records:
    kinds[rec['kind']] = kinds.get(rec['kind'], 0) + 1
print(f"{len(records)} checked lines ({', '.join(f'{k} {n}' for k, n in sorted(kinds.items())) or 'none yet'}); {fetched} pictures fetched")
