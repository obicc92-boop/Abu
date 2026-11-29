"""Gives each lectionary record its date (YYYY-MM-DD), reading the month and day it prints and the year from its order.

    python3 -I dated.py rec-2019.jsonl 2018-12-02 > dated-2019.jsonl
Splits a record holding two dates (a holy day's line under another), and prints any record whose date can't be read.
"""
import datetime
import json
import re
import sys

MONTHS = {'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6, 'jul': 7, 'aug': 8, 'sep': 9, 'oct': 10, 'nov': 11, 'dec': 12}
recs = [json.loads(l) for l in open(sys.argv[1])]
day = datetime.date.fromisoformat(sys.argv[2])
out = []
for r in recs:
    text = r['date'].replace(' ', '')
    m = re.match(r'^(?:Sun|Mon|Tues?|Wed|Thu(?:rs?)?|Fri|Sat)[a-z]*\.?([A-Za-z]{3})[a-z]*\.?(\d{1,2}|I)', text)
    if not m or m.group(1).lower() not in MONTHS:
        print('unread:', r['date'], file=sys.stderr)
        if out:
            out[-1]['names'].append(r['date'])  # a name line that looked like a date ("Sunday of the Passion")
        continue
    month, d = MONTHS[m.group(1).lower()], 1 if m.group(2) == 'I' else int(m.group(2))
    # The next date with that month and day, within a week of the last one.
    for ahead in range(0, 8):
        cand = day + datetime.timedelta(days=ahead)
        if (cand.month, cand.day) == (month, d):
            break
    else:
        # A misprint (21 October printed as the 16th): each record is the day after the last.
        cand = day + datetime.timedelta(days=1)
        print('misprinted:', r['date'], 'taken as', cand, file=sys.stderr)
    day = cand
    r['iso'] = day.isoformat()
    out.append(r)
for r in out:
    print(json.dumps(r, ensure_ascii=False))
seen = {r['iso'] for r in out}
start = datetime.date.fromisoformat(sys.argv[2])
missing = [(start + datetime.timedelta(days=i)).isoformat() for i in range(364) if (start + datetime.timedelta(days=i)).isoformat() not in seen]
print('missing days:', missing, file=sys.stderr)
