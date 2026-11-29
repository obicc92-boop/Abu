-- Changes to a song live for everyone go through the group's creator (the owner, 29 November 2026: "The edit should
-- go through the group creator"). A member's change to such a song is kept here, waiting, and the song stays as it
-- is until the person who started the group it was shared from puts the change in (or says no). See
-- src/domain/song-edits.ts.
create table song_edits (
  id text primary key,
  song_id text not null references songs (id) on delete cascade,
  -- The group the song was shared from, whose creator (or, if they've left or stepped down, its leaders) decides.
  group_id text not null references groups (id) on delete cascade,
  proposed_by text not null references profiles (id) on delete cascade,
  title text not null,
  composer text not null default '',
  doh integer not null,
  time_signature text not null,
  tags text not null default '[]',
  solfa text not null default '',
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  reviewed_by text references profiles (id) on delete set null,
  reviewed_at text,
  note text check (note is null or length(note) <= 300)
);
create index song_edits_song_idx on song_edits (song_id, status);
create index song_edits_group_idx on song_edits (group_id, status);
-- One change waiting from each person a song: a newer one replaces it.
create unique index song_edits_waiting_idx on song_edits (song_id, proposed_by) where status = 'pending';
