-- The bell at the top of Home (the owner's request, 30 November 2026: "on top of that homepage where the profile is,
-- you can put the notification icon there"): alerts are now kept 30 days (a day before) and listed there, each read
-- or not, and of a kind for its icon: 'song' (a change waiting, put in or said no to), 'notice' (a leader's notice).
alter table alerts add column read_at text;
alter table alerts add column kind text not null default 'general';
