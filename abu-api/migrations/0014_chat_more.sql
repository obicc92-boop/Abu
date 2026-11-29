-- Messaging, more (owner's request, 29 November 2026: "Mentions and editing a sent message", phones' own app, and
-- messages written without a connection).

-- An edited message says so.
alter table messages add column edited_at text;

-- Who a message mentions (@Name): told so, and their chat shows "@" until it's read.
create table message_mentions (
  message_id text not null references messages (id) on delete cascade,
  user_id text not null references profiles (id) on delete cascade,
  primary key (message_id, user_id)
);
create index message_mentions_user_idx on message_mentions (user_id);

-- A message written without a connection waits on the phone and is sent when it's back, perhaps more than once if a
-- reply was lost: the phone's own id for it makes the second send give back the first.
alter table messages add column client_id text;
create unique index messages_client_idx on messages (sender_id, client_id) where client_id is not null;

-- Phones' own app is notified through Expo's push service (an Expo push token), browsers by Web Push.
alter table push_subscriptions add column kind text not null default 'web' check (kind in ('web', 'expo'));
