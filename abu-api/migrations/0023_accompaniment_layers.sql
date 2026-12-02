-- More of a score's instruments beside a song's accompaniment, each played on its own sound (the owner, 2 December
-- 2026: Handel's trumpets and timpani over the Hallelujah Chorus's strings, "add … as extra layers"): a JSON list of
-- { label, instrument, notes } (abu-app/src/solfa/accompaniment.ts, AccLayer); null for most songs.
alter table song_accompaniments add column layers text;
