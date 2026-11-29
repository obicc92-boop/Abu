# SolfaScores app plan

Agreed with the owner on 11 November 2026. It covers how the app is organised, from first open to every tab, and the look. The decisions table in `CLAUDE.md` is the short version; the prototype (`prototype/index.html`) still shows the detailed behaviour of screens that already exist there.

## What SolfaScores is for

Choirs and music groups that read tonic sol-fa use SolfaScores to learn their parts, run rehearsals and services, and organise the group. The first users are Nigerian church choirs (Catholic, Anglican, Pentecostal) and bands; then the rest of Africa and beyond.

What sets it apart from the choir apps that exist abroad (cori, Choir Genius, Chorus Connection, Chorilo):

- **Sol-fa first**, the notation Nigerian choirs actually read.
- **Parts are played from text, not recordings.** A song is a few kilobytes, so a whole repertoire costs less data than one WhatsApp voice note.
- **Made for how Nigerian choirs work:** Mass and service sections, WhatsApp as the channel, cheap Android phones, church halls with no data.

Research behind this (November 2026): no app was found that teaches choir parts in tonic sol-fa for Nigerian choirs. [Songs for Worship Pro](https://apps.apple.com/app/id6759032305) shows sol-fa for hymns but doesn't teach parts or organise choirs. Choir apps abroad cover attendance, announcements, setlists and QR check-in, around staff notation and recorded practice tracks: [cori](https://play.google.com/store/apps/details?id=app.cori.android), [Choir Genius](https://www.choirgenius.com/conductor), [Chorus Connection](https://chorusconnection.com/concert-and-rehearsal-management), [Chorilo](https://custom.chorilo.com/en/blog/anwesenheitsliste-probe-mobile-app). See also the University of Nigeria study on [sol-fa and staff notation in Nigerian choral learning](https://njh.com.ng/admin/img/paper/NJH-30-2-2022-48-60.pdf).

## Decisions (11 November 2026)

| Topic | Decision |
|---|---|
| Tabs | **Home · Songs · Schedule · Group · Me.** Learning lives on Home. |
| Sign-in | **Email and password for now**, so no domain or Google setup is needed yet. Email codes and Google come later (they attach to the same accounts), then phone number with an SMS code. |
| Joining with a code | **Instant by default**, with a switch for the leader to approve new members. |
| Practice privacy | Leaders see **totals per part** (practice, and how many marked "I know my part"). Each member's own practice history is visible only to them. |
| Roles | **Leader, part leader and member** only, for now. |
| Look | The **draft icon and motif** in `design/brand-draft.html`, to refine later. |

## The five tabs

| Tab | What it's for |
|---|---|
| **Home** | What's happening now: the next service or rehearsal, replying, checking in, what to learn, notices |
| **Songs** | The library: find, play, add and upload songs |
| **Schedule** | Services, rehearsals and concerts; song orders; attendance; Rehearse and Perform |
| **Group** | Members by part, notices, attendance reports, settings |
| **Me** | Your profile, your groups, your practice, settings |

People with no group keep the same tab positions. **Schedule** becomes **Setlists**, and **Group** becomes **Groups** (join or start one).

"Schedule" rather than "Events", because in Nigerian English "event" suggests parties and event centres.

## Onboarding

Goal: a new member hears their own part within a minute.

1. **Welcome:** the SolfaScores mark and name on the red motif, the line "Learn your part. Keep your choir together.", and three large choices:
   - I have a group code or link
   - I lead a choir or band
   - Just me

   A fourth, **Look around first**, lets anyone browse and play the public library without an account. SolfaScores asks them to sign up only when they save a song or join a group.
2. **Sign in** with Google or email.
3. **Join a group:**
   - An invite link from the choir's WhatsApp group fills in the code; a code can also be typed.
   - A preview card shows the group name, church and town, leader, and number of members.
   - The new member enters their name and voice part: "Not sure? Pick the closest; your leader can change it."
   - They're in straight away, unless the leader has switched on approval. Then they see "Waiting for Emeka to let you in".
4. **Start a group:**
   - Enter the group name, type, church and location, and your own part.
   - **Invite your members:** a WhatsApp share button with a ready-made message, the 6-letter code, and a QR code to show at rehearsal.
   - Add the first songs from the library, or type them.
   - Plan your first service.
5. **Just me:** name and usual part, then straight to the personal home.
6. **First song moment:** Home highlights one song: "Start here: tap play and hear your part."
7. **Notifications:** ask after the first reply to a rehearsal ("Get reminders?"), never on the first screen.

## What each tab contains

### Home
- A greeting, your part as a coloured chip, and the group switcher.
- **The next service or rehearsal** as the red hero card:
  - a countdown
  - **Open song order**
  - **Going / Can't come** right on the card
- On rehearsal day, a large **Check in** button where you enter the 4-digit code.
- **Learn for upcoming services:** songs from the next services and rehearsals, grouped by service ("Sunday Mass: 6 songs, 4 learned"). Each shows how often you've practised and a tick for **I know my part**. "See all" opens the full list, with "Keep it fresh" songs from the repertoire.
- **Notes from your part leader**, for example "Tenors, watch bar 6".
- Latest notices, pinned first.
- Birthdays this week.
- **Leaders also see:**
  - a **To do** strip, for example "14 haven't replied", "Attendance not marked", "2 songs have no sol-fa"
  - quick buttons: **Plan a service**, **Post a notice**, **Add a song**
  - **readiness per part**, for example "Altos: 7 of 9 ready for Sunday" (totals only)

### Songs
- **Search** by title, first line, composer or tag.
- **Views:** Our repertoire, All of SolfaScores, My saved songs.
- **Filters:**
  - has sol-fa
  - language: Igbo, Yoruba, Hausa, English, Latin, Pidgin
  - use: Entrance, Offertory, Communion, Praise, Worship, Thanksgiving
  - season: Advent, Christmas, Lent, Easter
- **Song rows** show a key badge, title, composer, and "sheet only" when nobody has typed the sol-fa yet.
- **Song page:**
  - **Contents:** the player (built), plus Words, Original sheet and Notes.
  - **Actions:** add to repertoire, add to a song order, download for offline, edit the sol-fa.
  - **Share to WhatsApp:** the link opens the web player even without the app.
- **Add a song:**
  - The round gradient **+** floating at the bottom right of the Songs tab (and the leader's To do on Home) opens a sheet from the bottom with four ways in: Write it, Scan a sheet, Paste sol-fa, From the library (built, 21 November 2026).
  - Write it is two steps (built, 21 November 2026): the song's details (title, composer, key, time, parts), then a page for writing the music, opening with the sol-fa keys up on the first line.
  - Type or paste sol-fa, checked as you type (built).
  - Attach the PDF or a photo of the original sheet.
  - Preview and play before saving.
  - Later: scan a sheet to a draft, and write with a pen.

### Schedule
- **A list** grouped as This week, Next week and Later, with a month view.
- **Service, rehearsal or concert page:**
  - date, time and venue
  - your reply
  - the song order by section
  - notes
  - **Rehearse** and **Perform**
  - for leaders and part leaders: attendance, and showing the check-in code full-screen
- **Planning a service:**
  - templates ("Sunday Mass")
  - copy last week's order
  - section names from the group type
  - "last sung 3 weeks ago" hints
- Rehearsals can repeat (every Tuesday and Thursday).
- **Perform** as already decided: read-only, no sound at all, large text, screen kept on, dark or light.

### Group
- **Header:** name, photo, type, and **Invite**.
- **Members grouped by part**, with attendance rates and roles.
- **Notices:** posted and pinned by leaders and part leaders.
- **Attendance reports** by member, part and month, with an export.
- **Settings:** section names, the leader's title, approval for new members, self check-in, leave the group.

### Me
- Your profile, and your part in each group.
- **Your groups** and My space, with switching between them.
- **Your practice:** this week, a gentle streak, songs you know. Private to you.
- **Downloads and storage**, plus a data saver that downloads sheets on Wi-Fi only.
- **Display and alerts:** text size, the Perform background, language, notifications.
- Help and feedback, and About.

## Roles

- **Leader:** everything: the group, members and roles, songs, schedule and song orders, all attendance, notices, settings.
- **Part leader:** marks attendance for their own part, posts notices, and writes notes for their part. Edits song orders when the leader switches on "Part leaders can edit song orders" (off by default).
- **Member:** learns songs, replies, checks in, and reads everything shared with the group.

## Look and feel

Drafts: `design/brand-draft.html` (sources in `design/brand/`).

- **Feel:** warm, celebratory and dignified, not generic office software; since 21 November 2026, darker and more like Suno (the owner's picture of the app).
  - **Suno's style, in white and in black** (owner, 21 November 2026): a plain white or plain black page, grey cards, pill buttons, and Suno's warm orange-red running into pink as the one main colour (main buttons, the play button, the glow on feature cards). Gold marks celebration (a learned song, a streak); the parts keep their colours.
  - **Part colours are the signature**: avatar rings, chips and the score. A part is shown by its colour, never by a letter beside the music (an "S" or "T" there reads like soh or te): in the score each row has a coloured edge and its notes in the part's colour, with a key to the colours on top that marks your own part ("Alto (you)"). Notes use a darker shade on light backgrounds and a lighter one on dark (`partInk`), at least 5:1 contrast.
- **Type:** Marcellus for the name and big titles, Figtree for the interface, JetBrains Mono for the score.
- **App icon (draft, in the app now):** an open music book on red, with notation on the left page, a pair of notes on the right, and a gold ribbon marker like a hymnal's.
  - An earlier draft of four rising bars was dropped because it looked like a phone's signal icon.
- **Background for red screens and cards:** a soft light, brightest behind the words and deepening towards the edges, with faint sol-fa colons (beat marks, like the gold colon in s:s) that clear away from the words. It replaced the adire rings pattern, which clashed with the letters (owner's choice, 19 November 2026).
  - Only on the welcome screen, the next-service card and empty screens, in one colour at low strength.
  - Never behind the score, words or lists.
  - A Nigerian illustrator could redraw it later.
- **For every member, including the elders:**
  - body text of at least 16 point, and large tap targets
  - a text-size setting
  - words beside icons, never icons alone
- **Small moments:** the beat highlight, a soft vibration on taps, a gold tick for "I know my part".
- **Opening animation** (built): the still splash hands over to an animation of the same frame.
  - The s:s mark bounces, a glow and sound rings spread from it, the sol-fa scale (d r m f s l t d', each syllable in its own soft colour, both dohs white) bursts out of it and pops up all over the screen, kept clear of the name, and "SolfaScores" rises in.
  - Only sol-fa: no staff notes and no stars (owner's request, 19 November 2026). Lah is drawn with a small curl at the foot, since the font's plain "l" looks like a bar line (`Syllable` in `animated-splash.tsx`).
  - About two seconds, and a tap skips it.
  - A plain fade when the phone is set to reduce motion; once per visit on the web.
  - Code: `abu-app/src/splash/`.

## Nigeria-first

- **Data:** songs are text, and the sound is made on the phone. Songs for upcoming services download automatically for church halls with no data.
- **WhatsApp:** invite links, and sharing songs, song orders and notices into choir groups. No in-app chat.
- **Phones:**
  - Test on Tecno, Infinix and itel phones with 2–3 GB of memory, and keep the Android download small.
  - Make the website installable to the home screen for phones with no room for another app.
- **Language:** English first, then Igbo, Yoruba, Hausa and Pidgin. Lyrics must show ẹ, ọ, ṣ, ụ and tone marks correctly.
- **Church life:** section names per denomination; liturgical seasons as song tags.
- **Payments, later:** Flutterwave and Stripe (owner's choice, 19 November 2026), priced in naira. Stripe needs a company registered outside Nigeria; see `docs/oremus-scope.md`.

## Building the MVP

Each milestone ends merged, pushed and deployed. Home grows with them: each milestone adds its cards to Home.

1. **Database.** *Done.* The D1 schema (groups, members, songs, repertoire, services and song orders, replies, attendance, notices, practice) and the Worker's access rules for who can see and change what (for example, part leaders mark only their own part, and practice is private). Tests cover both.
2. **Sign-in and onboarding.** *Done.*
   - Email and password sign-in (codes and Google later).
   - The welcome screen; joining by code or invite link (instant, or waiting for approval); starting a group with the WhatsApp invite step; "Just me"; "Look around first".
   - The five-tab shell.
3. **Songs.** *Done.*
   - The library from the database, with search and filters.
   - Adding and editing sol-fa with the live check; attaching the original sheet.
   - Our repertoire and My songs; the player on real songs; private practice counts.
4. **Schedule.** *Done.* Services, rehearsals and concerts; song orders edited section by section (several songs per section, sections named freely, renamed and moved; add, remove, copy an earlier order, "last sung" hints); replies; Rehearse and Perform; weekly repeating rehearsals; the next service, "Learn for upcoming" and readiness on Home. Still to come: the month view, and rehearsals on two days a week in one go (for now, plan each day's series).
5. **Attendance.** *Done.* Marking (leaders anyone, part leaders their own part; mark the rest present or absent), self check-in with the 4-digit code from Home or the rehearsal page, the code shown full screen, attendance rates (leaders and part leaders see everyone's, members their own), and reports by part, month and member with a spreadsheet export.
6. **Group and Me.** *Done.*
   - Group: members by part, changing parts and roles, notices to everyone or one part (post, pin, delete), settings (approval, self check-in, part leaders editing orders, name, leader's title, section names).
   - Me: profile, your part in each group, switching groups, your practice (this week, songs you know, a gentle streak), changing your password, Perform's background, About.
   - Later: the group photo, birthdays, text size, language and notifications. Downloads and the data saver move to milestone 7.
7. **Offline and installable.** *Done (web).* The whole app kept on the phone by a service worker, with "New version ready"; songs, song orders and notices for the next three weeks saved while online; sheets on Wi-Fi only with the data saver; signed in and playing offline, with plays sent later; installable from the browser. Phones: data kept; sheets and connection detection still to do.
8. **Pilot ready.** *Built; the owner's steps below.*
   - Home complete: the next service with a countdown, replying, checking in, learning by service, readiness per part, and the leader's To do with quick buttons. *Done.*
   - Invite links shared to WhatsApp, a QR code to scan at rehearsal, reminders to reply, and services shared on WhatsApp. *Done.*
   - The Android build tested on Tecno, Infinix and itel phones. *Ready to build (owner).*
   - The pilot choir onboarded. *Owner.*

### Finishing the MVP: to do

Made 22 November 2026, at the owner's request, from what milestones 1 to 8 left. Tick each one off here as it's done.

**To build:**

- [ ] **Forgot password.** *Built and tested, 22 November 2026; waiting for the owner's Cloudflare steps below.* "Forgot your password?" on Sign in asks for your email and sends a link (from no-reply@solfascores.com, through Cloudflare's Email Service) that opens a page to choose a new password. The link works for one hour and once; saving the new password signs the account out on every phone. It says the same whether or not there's an account, and sends at most 3 links an hour to an account and 60 for everyone. Code: `sendResetPassword` in `abu-api/src/auth.ts`, the email in `abu-api/src/email.ts`, the pages `abu-app/src/app/forgot-password.tsx` and `reset-password.tsx`. The link on Sign in stays hidden (`FORGOT_PASSWORD` in `abu-app/src/app/auth.tsx`) until a real email has got through; solfascores.com/forgot-password works already, to try it.
- [x] **The Schedule's month view**, beside the list (This week, Next week, Later). *Done 29 November 2026:* List and Month on the Schedule (the choice kept on the phone); the month Monday first, a dot for each service or concert (the main colour) and rehearsal (grey), today ringed; a day tapped lists its events, with "Plan on this day" for leaders (`src/components/month-view.tsx`).
- [x] **Rehearsals on two days a week in one go**, for example Tuesday and Saturday for the next 12 weeks. *Done 29 November 2026:* "Also on" day chips under "Repeat every week" on the Plan screen, at the same time, each day repeated as the first ("8 rehearsals: Mondays and Fridays for 4 weeks, at 6:00 PM, from Mon 30 Nov"); the API's `also_at`.
- [x] **Phone app: sheets kept offline**, as the web app keeps them (on Wi-Fi only with the data saver). *Done 29 November 2026, not yet tried on a phone:* kept in the app's storage with the session cookie, and opened with the phone's own apps (a PDF reader, the gallery) through the share sheet, the kept copy without data (`src/lib/sheets-cache.ts`).
- [x] **Phone app: knowing when it's offline**, so the "Offline" bar shows and changes say "No connection". *Done 29 November 2026, not yet tried on a phone:* expo-network tells TanStack Query (`src/lib/network.ts`), and whether it's Wi-Fi for the data saver.
- [x] **Phone app: Download the register while signed in.** Today it opens the browser, which isn't signed in. *Done 29 November 2026, not yet tried on a phone:* fetched with the session cookie and handed to the share sheet, to save to Files or Drive or send (`src/lib/download.ts`).
- [x] **Deleting your own account** (the Play Store asks for it, in the app and on the web). *Done 29 November 2026:* Me → Account → Delete your account, with the password (`abu-api/src/domain/account.ts`). For the Play Store's "delete account" link, give solfascores.com/me (sign in, then Delete your account).

**To check on a phone,** once the Android build is made:

- [ ] The player and the sounds (Synth, Piano, Strings, Choir, Choir 2) on Tecno, Infinix and itel phones. Nobody has heard them on a phone yet.
- [ ] The owner's checklist under "The Android test build", below.

**The owner:**

- [ ] **Switch to Cloudflare's Workers Paid plan** (owner's decision, 22 November 2026: US$5 a month, with 3,000 emails a month included, then US$0.35 per 1,000). Forgot password needs it to send email to any address. It also lifts the free plan's daily limit on Cloudflare's AI for scanning (about 165 corrections a day). In the Cloudflare dashboard, open **Workers & Pages** and choose to upgrade to Workers Paid (the dashboard's menus move; Cloudflare's billing help has the current steps).
- [ ] **Set up solfascores.com for sending.** In the dashboard: **Compute** → **Email Service** → **Email Sending** → **Onboard Domain**, choose solfascores.com, and **Done**. Cloudflare adds the records itself (MX, SPF and DKIM on `cf-bounce.solfascores.com`, and DMARC), usually ready in 5 to 15 minutes. Then open solfascores.com/forgot-password, enter your own email, and tell the builder whether the email came (and whether it landed in Spam). Once it does, the link goes on Sign in.
- [ ] **Make the Android test build**, and check it on the phones (steps below).
- [ ] **Bring in the pilot choir** (steps below). This can start on the web app before the Android build.

Not part of the MVP, and left for later as the plan says: notifications, the admin page for seeing every song, the group photo, birthdays, text size, language, other ways to sign in (email codes, Google, phone number), and scanning in the phone app (scanning, staff sheets included, is in the web app).

### Pilot ready: the owner's steps

**1. The Android test build (about 30 minutes, mostly waiting).**

1. Make a free account at expo.dev.
2. On the Mac, in `abu-app/`: `npx eas-cli@latest login`, then `npx eas-cli@latest build --profile preview --platform android`.
3. The first time, EAS asks three things:
   - to create the project: yes;
   - for the **Android application id**: this is permanent once the app is on the Play Store, so choose it with the company name in mind (for example `com.yourcompany.abu`);
   - to generate a keystore: yes (EAS keeps it).
4. When the build finishes, EAS shows a link and a QR code. Open it on each phone, download the APK, allow "Install unknown apps" for the browser, and install.
5. On each phone (Tecno, Infinix, itel), check:
   - sign in, and switch between your groups;
   - play a song: all four parts sound right, and Mute, Solo and Tempo work;
   - Perform: big text, no sound, the screen stays on;
   - Home, Schedule and the song order load quickly, and WhatsApp sharing opens WhatsApp;
   - the app stays smooth with other apps open (these phones have little memory).
6. Tell the builder what didn't work, with a screenshot if you can.

Known gaps in the phone app: it keeps songs and orders offline but not sheets yet, and "Download the register" opens the browser, which isn't signed in. The web app (installed from Chrome) does both.

**2. Onboarding the pilot choir.**

1. The choirmaster creates the choir in SolfaScores (the web app at solfascores.com works today; installing it from Chrome puts it on the home screen).
2. At the next rehearsal, show the QR code (Group tab, then "Show QR code to scan at rehearsal"), or share the invite on the choir's WhatsApp group.
3. Plan the next service and its song order, and switch on self check-in if wanted.
4. After the first week, look at the To do, the replies and the attendance report, and note what the choir found hard.

**3. Done: the app's own domain.** SolfaScores is at solfascores.com (owner's decision, 18 November 2026), on the owner's Cloudflare account; the old address, abu.adalingo.workers.dev, sends browsers there. The same domain can send the sign-in emails later.

### What the owner needs to do

Everything runs on the owner's Cloudflare account, which Wrangler on the development Mac is already signed in to, so most milestones need nothing from the owner.

- **During milestone 2:**
  - Google sign-in needs an OAuth client in Google Cloud; Google's side can't live on Cloudflare. Step-by-step instructions will come at that point.
  - Email sign-in codes go out through Cloudflare's email service, which needs a domain on Cloudflare to send from.
- **Before the pilot:** done. The domain is solfascores.com, and it can send the sign-in emails.

## Order of work after the MVP

1. Invite links and WhatsApp sharing.
2. The installable website, fully offline.
3. "I know my part", and readiness per part for leaders.
4. Voice guides recorded by part leaders, replacing WhatsApp voice notes of each part.
5. Song history (last sung, how often).
6. A dues and levies tracker with Flutterwave.
7. Song suggestions from the church calendar.
8. Then, from `CLAUDE.md`: pen input, scan to draft, pitch feedback, choirmaster sync, staff notation, the song marketplace. The marketplace's scope (the OREMUS design scope, 19 November 2026), sorted into MVP and later, with the owner's open decisions, is in `docs/oremus-scope.md`.
