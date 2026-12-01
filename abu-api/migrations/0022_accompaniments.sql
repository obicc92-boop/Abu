-- A song's accompaniment (the owner, 1 December 2026: "how can you also transcribe the accompaniment so that it
-- plays along with the music?"): piano, organ or strings, written in the score the song came from, note for note, kept
-- beside its sol-fa (it isn't sol-fa: piano writing is chords). See src/domain/accompaniment.ts and
-- abu-app/src/solfa/accompaniment.ts. An admin listens to it before the song goes live (checked_by), as to each line.
create table song_accompaniments (
  song_id text primary key references songs (id) on delete cascade,
  source text not null check (source in ('score', 'made')),
  label text not null,
  instrument text not null check (instrument in ('piano', 'organ', 'strings')),
  -- [[start beat, length in beats, semitones from doh], ...]
  notes text not null,
  checked_by text references profiles (id) on delete set null,
  checked_at text,
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
