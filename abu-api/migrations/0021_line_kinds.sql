-- What a line's picture is of, for training SolfaScores' own readers on lines an admin has checked (the owner, 30
-- November 2026: checked songs teach the reader, "automatically in the app"): 'hand' or 'typed' (a scanned sol-fa
-- sheet), 'staff' (a scanned staff score), 'engraved' (a library score MuseScore drew). See src/domain/line-checks.ts.
alter table song_line_sheets add column kind text check (kind is null or kind in ('hand', 'typed', 'staff', 'engraved'));
update song_line_sheets set kind = 'engraved' where kind is null;
