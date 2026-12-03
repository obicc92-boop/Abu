-- Songs sung with their words (the owner, 3 December 2026: "So we do the sulfur part, the one they sing the sulfur
-- notation, and then the ones they sing the words. So you can now integrate it into the app… And it has to also pass
-- through the admin for each change. So the admin has to approve it again"). Sung on the owner's Mac by an AI singing
-- model (abu-app/scripts/sounds/solfa/singer.py), which takes the oldest job waiting here; each part's recording is in
-- SHEETS under singing/<song>/<job>/<part>.m4a. See src/domain/singing.ts.
create table song_singing (
  song_id text primary key references songs (id) on delete cascade,
  -- The job now: asked for (waiting), being sung on the Mac (singing), sung and waiting for an admin (ready),
  -- approved (approved: then it's the live one too), or not possible (failed, with why in `note`).
  job text not null,
  status text not null check (status in ('waiting', 'singing', 'ready', 'approved', 'failed')),
  -- The song's music it's sung from (a hash of its text, key and time), set when the Mac takes it.
  hash text,
  -- Beats a minute it was sung at (the song's starting tempo) and the seconds each part starts before beat 0.
  tempo integer,
  lead_in real,
  -- [{ "part": "S", "key": "singing/…/S.m4a", "seconds": 33.1, "bytes": 265000 }]
  parts text,
  note text,
  asked_by text references profiles (id) on delete set null,
  asked_at text not null,
  taken_at text,
  sung_at text,
  -- The recording everyone hears: the last one an admin approved, while the song's music is still what it was sung
  -- from (live_hash). Asking for it to be sung again keeps it playing until the new one is approved.
  live_job text,
  live_hash text,
  live_tempo integer,
  live_lead_in real,
  live_parts text,
  checked_by text references profiles (id) on delete set null,
  checked_at text
);
create index song_singing_status on song_singing (status, asked_at);
