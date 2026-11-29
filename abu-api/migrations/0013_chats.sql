-- Messaging inside SolfaScores (owner's request, 29 November 2026: "most of the communication would be inside the
-- app… even sending voice messages and sending someone singing their part"). Each choir has a group chat, a chat for
-- each part, and direct chats between its members. See src/domain/chats.ts.

-- A chat, by an id that says what it is: 'g:<group>' (everyone), 'p:<group>:<part>' (a part and the leaders), or
-- 'd:<group>:<person>:<person>' (two members, in id order). Made the first time it's opened.
create table chats (
  id text primary key,
  group_id text not null references groups (id) on delete cascade,
  kind text not null check (kind in ('group', 'part', 'direct')),
  part text,
  user_a text references profiles (id) on delete cascade,
  user_b text references profiles (id) on delete cascade,
  -- The group chat: only leaders and part leaders post (a leader's choice, as a WhatsApp admin can).
  leaders_only integer not null default 0 check (leaders_only in (0, 1)),
  last_message_at text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index chats_group_idx on chats (group_id, last_message_at);
create index chats_user_a_idx on chats (user_a);
create index chats_user_b_idx on chats (user_b);

-- text; voice (a voice message); singing (someone singing their part of a song, with the song and part); photo.
-- Voice, singing and photos are files in the R2 bucket abu-chat (media_key). A deleted message keeps its place, empty.
create table messages (
  id text primary key,
  chat_id text not null references chats (id) on delete cascade,
  sender_id text references profiles (id) on delete set null,
  kind text not null check (kind in ('text', 'voice', 'singing', 'photo')),
  body text not null default '' check (length(body) <= 4000),
  media_key text,
  media_type text,
  duration_ms integer,
  width integer,
  height integer,
  song_id text references songs (id) on delete set null,
  song_title text,
  part text,
  reply_to text references messages (id) on delete set null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text
);
create index messages_chat_idx on messages (chat_id, created_at);

-- One reaction a person to a message, as on WhatsApp.
create table message_reactions (
  message_id text not null references messages (id) on delete cascade,
  user_id text not null references profiles (id) on delete cascade,
  emoji text not null check (length(emoji) between 1 and 16),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (message_id, user_id)
);

-- Where each person has read up to, for unread counts.
create table chat_reads (
  chat_id text not null references chats (id) on delete cascade,
  user_id text not null references profiles (id) on delete cascade,
  read_at text not null,
  primary key (chat_id, user_id)
);

-- Phones and browsers to notify of new messages (Web Push). A push carries nothing: the service worker asks the API
-- what's new, so no message ever passes through a push service.
create table push_subscriptions (
  endpoint text primary key,
  user_id text not null references profiles (id) on delete cascade,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index push_user_idx on push_subscriptions (user_id);
