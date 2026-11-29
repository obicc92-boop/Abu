-- Songs shared with everyone go live once an admin says yes (owner's request, 29 November 2026: "the admin can accept
-- or authorize any song published by other users"). review: 'pending' (waiting), 'approved' (live for everyone),
-- 'declined' (with a note: still seen by its group, or whoever shared it); null for songs not shared with everyone.
-- An admin's own songs for everyone are approved as they're saved. Admins are named by email in the ADMIN_EMAILS
-- secret; is_admin is that, kept on the profile so the song rules (seenBy) can see it.
alter table songs add column review text check (review in ('pending', 'approved', 'declined'));
alter table songs add column review_note text;
alter table songs add column reviewed_by text references profiles (id) on delete set null;
alter table songs add column reviewed_at text;
alter table profiles add column is_admin integer not null default 0;
-- Songs already open to everyone stay live.
update songs set review = 'approved' where audience = 'everyone';
create index songs_review_idx on songs (review);
