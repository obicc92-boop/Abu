-- Fixes from the review before colleagues test (29 November 2026).

-- Trending counts each person's plays of a song once a day (many plays by one person, or a script, can't lift it).
create table song_day_players (
  song_id text not null references songs (id) on delete cascade,
  day text not null,
  user_id text not null references profiles (id) on delete cascade,
  primary key (song_id, day, user_id)
);

-- A chat's file belongs to one message: another message can't take it (and delete it with itself).
create unique index messages_media_idx on messages (media_key) where media_key is not null;
