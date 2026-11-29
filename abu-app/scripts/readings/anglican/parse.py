"""Turns a Church of Nigeria lectionary PDF's text items (items.mjs) into one record a day, as JSON lines.

Columns are told apart by where the header's words sit; characters on a row are joined into words where they touch.
"""
import json
import re
import sys

items = json.load(open(sys.argv[1]))
year_hint = int(sys.argv[2])

# Header positions, from the first page's "Date Morning Evening Holy Comm. Liturgical".
def header(page_items):
    rows = {}
    for i in page_items:
        rows.setdefault(i['y'], []).append(i)
    for y, row in rows.items():
        text = ''.join(i['s'] for i in sorted(row, key=lambda i: i['x']))
        if 'Morning' in text.replace(' ', '') and 'Evening' in text.replace(' ', ''):
            row = sorted(row, key=lambda i: i['x'])
            joined, xs = '', []
            for i in row:
                for ch in i['s']:
                    joined += ch
                    xs.append(i['x'])
            def at(word):
                k = joined.replace(' ', '').find(word)
                stripped = [x for x, ch in zip(xs, joined) if ch != ' ']
                return stripped[k] if k >= 0 else None
            return y, [at('Morning'), at('Evening'), at('Holy'), at('Liturgical')]
    return None, None

pages = {}
for i in items:
    pages.setdefault(i['p'], []).append(i)

records, current = [], None
DATE = re.compile(r'^(Sun|Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat)\.?\s*([A-Za-z]+)\.?\s*(\d{1,2})')
for p in sorted(pages):
    hy, cols = header(pages[p])
    if cols and all(cols):
        bounds = [cols[0] - 6, cols[1] - 6, cols[2] - 6, cols[3] - 6]
    else:
        hy = None  # no header on this page: every row is a day's
    # Rows within 3 points of each other are one line (a date and its psalms can sit a point apart).
    rows, ys = {}, sorted({i['y'] for i in pages[p]}, reverse=True)
    line_of = {}
    for y in ys:
        line_of[y] = next((k for k in rows if 0 <= k - y <= 3), y)
        rows.setdefault(line_of[y], [])
    for i in pages[p]:
        rows[line_of[i['y']]].append(i)
    for y in sorted(rows, reverse=True):
        row = sorted(rows[y], key=lambda i: i['x'])
        flat = ''.join(i['s'] for i in row).replace(' ', '')
        if ('Morning' in flat and 'Evening' in flat) or re.search(r'LECTIONARY|Lectionary|ChurchYearCalendar|^Colours$', flat):
            continue
        # Join characters into words: a gap wider than a space starts a new word.
        words, last_end = [], None
        for i in row:
            if last_end is None or i['x'] - last_end > 2.2:
                words.append([i['x'], i['s']])
            else:
                words[-1][1] += i['s']
            last_end = i['x'] + i['w']
        cells = ['', '', '', '', '']
        for x, s in words:
            col = sum(1 for b in bounds if x >= b)
            cells[col] = (cells[col] + ' ' + s).strip()
        m = DATE.match(cells[0].replace(' ', ''))
        if m:
            current = {'page': p, 'date': cells[0], 'names': [], 'M': [], 'E': [], 'HC': [], 'colour': []}
            records.append(current)
            rest = cells[0][len(m.group(0)):] if False else ''
        elif current is None:
            continue
        else:
            if cells[0]:
                current['names'].append(cells[0])
        for k, c in zip(['M', 'E', 'HC', 'colour'], cells[1:]):
            if c:
                current[k].append(c)
for r in records:
    print(json.dumps(r, ensure_ascii=False))
