-- Checking a song line by line against its original sheet before it goes live (the owner, 30 November 2026: "place
-- the original sheets line by line with the transcribed software line by line so that the admin will check… all of
-- the lines… before any songs are approved… there has to be a human check"). See src/domain/line-checks.ts.

-- The original sheet's lines: a picture of each line of music in the song's text, counted from 1 in its order (in
-- the SHEETS bucket under lines/<song>/, served by key like covers).
create table song_line_sheets (
  song_id text not null references songs (id) on delete cascade,
  line integer not null check (line >= 1),
  sheet_key text not null,
  width integer not null,
  height integer not null,
  primary key (song_id, line)
);

-- An admin's "Looks right" on a line, with the line's text as it was: a line changed afterwards needs checking again.
create table song_line_checks (
  song_id text not null references songs (id) on delete cascade,
  line integer not null,
  text text not null,
  checked_by text references profiles (id) on delete set null,
  checked_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (song_id, line)
);
