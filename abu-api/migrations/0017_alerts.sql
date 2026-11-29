-- Notifications that aren't chat messages (the owner, 29 November 2026: "Yes" to telling the group's creator when a
-- change to a song waits for them, and its writer when it's put in or said no to). A push carries nothing
-- (src/push.ts): the service worker asks GET /api/push/latest, which gives these (the last few minutes') and the
-- newest unread message. Phones' own app gets the title and body in the push. Kept a day.
create table alerts (
  id text primary key,
  user_id text not null references profiles (id) on delete cascade,
  title text not null,
  body text not null,
  url text not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
create index alerts_user_idx on alerts (user_id, created_at);
