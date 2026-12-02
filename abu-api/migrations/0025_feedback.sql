-- Feedback on SolfaScores from the people using it (the owner, 2 December 2026: "a feedback channel on the project
-- where current users like composers, arrangers, those who upload their works, can write comments and drop audio as
-- feedback… compile the feedbacks at a place so we don't lose it when it's posted on WhatsApp"). Each a post: words,
-- a voice note, up to four photos (screenshots), and the song it's about if any; open until an admin marks it done.
-- Replies under it, in words or a voice note. Seen by everyone signed in. Files in the abu-chat bucket, under
-- feedback/<who sent it up>/. See src/domain/feedback.ts.
create table feedback (
  id text primary key,
  author_id text references profiles (id) on delete set null,
  body text not null default '',
  voice_key text,
  voice_ms integer,
  -- [{ key, width, height }]
  photos text,
  song_id text references songs (id) on delete set null,
  status text not null default 'open' check (status in ('open', 'done')),
  done_by text references profiles (id) on delete set null,
  done_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index feedback_by_time on feedback (created_at);

create table feedback_replies (
  id text primary key,
  feedback_id text not null references feedback (id) on delete cascade,
  author_id text references profiles (id) on delete set null,
  body text not null default '',
  voice_key text,
  voice_ms integer,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index feedback_replies_by_post on feedback_replies (feedback_id, created_at);
