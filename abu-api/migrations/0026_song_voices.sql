-- Who sings each song: its voices ("Choir", "Tenor solo", "Duet", "Choir with bass solo"…), kept to search and filter
-- by (the owner, 3 December 2026: "It helps whoever is searching, if the song is also described according to the
-- vocal arrangements. Eg: solo, duet, trio, choir"). Chosen with the song (among its tags) or else worked out from its
-- parts, on every save (abu-app/src/solfa/voices.ts, src/domain/songs.ts). Null until a song saved before this is
-- filled in (scripts/fill-voices.mjs) or saved again; the app works it out from the parts meanwhile.
alter table songs add column voices text;
