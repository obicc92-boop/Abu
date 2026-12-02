-- Where each bar and each voice's staff is in a sheet's line picture (the owner, 2 December 2026, on Check line by
-- line: "both the staff score & the solfa score move across the screen depending on which part or the whole choir
-- parts the reviewer selected"): JSON { bars: [[left, right], ...], staves?: { S: [top, bottom], ... } }, in the
-- picture's pixels. For the library's lines (abu-reader/scripts/library-line-layout.ts); null for a scan's.
alter table song_line_sheets add column layout text;
