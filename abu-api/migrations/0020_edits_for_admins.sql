-- A change to a song live for everyone goes live only once an admin has put it in (the owner, 30 November 2026: "No
-- song should go without the admin having a look at it and put it live by himself", choosing "Group creator, then
-- admin"). See src/domain/song-edits.ts.

-- Who a waiting change waits for: the group's creator, then an admin (a change to a song live for everyone).
alter table song_edits add column stage text not null default 'creator' check (stage in ('creator', 'admin'));
-- Who passed it on to the admins (the group's creator who said yes to it, or made it), and when.
alter table song_edits add column passed_by text references profiles (id) on delete set null;
alter table song_edits add column passed_at text;
create index song_edits_stage_idx on song_edits (stage, status);
