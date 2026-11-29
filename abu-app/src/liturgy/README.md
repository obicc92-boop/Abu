# The Church's calendar

Asked for on 29 November 2026 by a colleague of the owner: "*For the Catholics*: let's consider automating the Sundays with the way the Church organizes her calendar together with the Gregorian calendar. E.g. next Sunday is First Sunday of Advent, Year A/B. Put into consideration also all the feasts, solemnities, optional memorials etc. The different readings and psalm… The same goes for the week days. As well as the colour of vestment." The owner said to do it in steps, one after the other: (1) the day, its rank, the year and the colour for every day; (2) the readings for Sundays and feasts, with songs suggested for the day; (3) weekday readings; then the same for Anglican choirs. The central message (a theme for each Sunday) was left out by the owner as not so important.

## Step 1: the day (done)

`liturgicalDay('2026-11-29')` gives the First Sunday of Advent: rank `sunday`, colour `purple`, season `advent`, week 1, Sunday year `B`, weekday year `I`. `massOf(date, time)` gives the Mass a service is: from 4 PM the evening before a Sunday or solemnity it's that day's (the Saturday evening Mass, Christmas Eve's Vigil Mass). Nothing is looked up and nothing is sent anywhere: Easter is calculated (the Gregorian rule), everything else follows from it and from Christmas, and the saints' days are in `saints.ts`.

- **Which celebration a day keeps** follows the Table of Liturgical Days (Universal Norms on the Liturgical Year and the Calendar, nos. 59 to 61). A solemnity that can't be kept on its day moves to the next day free of the first eight ranks (the Immaculate Conception on the Second Sunday of Advent to the Monday). Saint Joseph in Holy Week goes to the Saturday before Palm Sunday. The Annunciation in Holy Week or Easter week goes to the Monday after the Second Sunday of Easter. Saint John the Baptist goes to 23 June when the Sacred Heart or Corpus Christi takes the 24th (Rome's direction for 2022). Feasts and memorials that lose their day are left out that year. In Lent, from 17 to 24 December and in the octave of Christmas, a memorial can still be kept as an optional one (`options`). Two obligatory memorials on one day (the Immaculate Heart and Saint Anthony in 2026) keep the first and offer the second. A free Saturday in Ordinary Time offers "The Blessed Virgin Mary on Saturday".
- **Nigeria** (the default calendar):
  - The Epiphany is kept on the Sunday from 2 to 8 January. The Baptism is the Sunday after it, or the Monday when the Epiphany falls on the 7th or 8th.
  - Corpus Christi is kept on the Sunday after Trinity.
  - The Ascension stays on Thursday, **as the owner confirmed** (29 November 2026: "the Ascension on Thursday 14 May"). GCatholic's Nigeria calendar has it there too, and a Lagos parish kept it on Thursday 29 May 2025 as a holy day of obligation, though the Archdiocese of Onitsha's 2026 diary has it on Sunday 17 May. Switching is one flag (`ascensionOnSunday`).
  - Nigeria's own days come from GCatholic's Nigeria calendar for 2025 to 2027 (`NIGERIA_ADDS`). They are Our Lady, Queen of Nigeria (1 October, solemnity), Saint Patrick (17 March, feast, patron of Nigeria), Blessed Iwene Tansi (20 January, feast), Our Lady Mother of Africa (30 April, feast), All Saints of Africa (6 November), Our Lady Help of Christians, Saint Daniele Comboni, and Africa's saints and blesseds.
  - Fabian and Sebastian, Pius V and Thérèse move to 19 January, 28 April and 3 October.
- **Names** are the Roman Missal's, in words: "Twenty-Ninth Sunday in Ordinary Time", "Monday of the First Week of Advent", "Saint Andrew, apostle". `title` is the short form a service takes ("Saint Andrew").
- **Colours**: green, purple, white, red; "rose or purple" on Gaudete and Laetare Sundays; "purple or black" for All Souls. Holy Thursday is white (the evening Mass) and Holy Saturday white (the Vigil).
- **Years**: Sunday year A, B or C from the First Sunday of Advent (2026–27 is B); weekday year I in odd years, II in even. `readingYear` shows the Sunday year on Sundays and the moveable feasts read like them. It shows the weekday year on weekdays and memorials in Ordinary Time, where the first reading changes with it. It shows nothing for a saint's own feast.

**In the app**, a Catholic choir's Mass shows the day under the date on the Plan screen and on the Mass's page (`src/components/church-day.tsx`): a dot in the vestments' colour (`vestmentColors` in `src/theme/tokens.ts`), the day's name, "Year B · Purple", and "Or: Saint …" when a saint may be remembered instead. Until the leader types a title, the Mass is named after the day ("First Sunday of Advent"; a 6 PM Saturday Mass takes the Sunday's name, marked "Vigil Mass of"). Rehearsals, concerts and other kinds of group see nothing new.

**How it was checked** (29 November 2026). Every day of 1990 to 2100 was compared with romcal 3.0 (`romcal` and `@romcal/calendar.general-roman` on npm, MIT), set to the general calendar: 40,542 days.

- The names, ranks, colours, seasons, Sunday and weekday years agree, with no week number different. The only differences are wording ("Advent Weekday (17 December)" against "December 17"), the Triduum days (romcal names Thursday morning's Chrism Mass and gives Holy Saturday no colour), and romcal's own slips:
  - it leaves the Annunciation out when 25 March is a Sunday of Lent (1990, 2001, 2007, 2012), where the norms move it to the Monday;
  - it lets the Immaculate Heart memorial take Saint Peter and Saint Paul in 2019, the Visitation in 2008 and Saint John the Baptist in 1995, 2006, 2017 and 2028;
  - it loses Saint John the Baptist when the Sacred Heart takes 24 June (2022).
- Nigeria's calendar was compared with GCatholic's for 2025 to 2027 (its iCal files, 1,095 days): every day's celebration, rank and colour agree. The differences are wording, the Immaculate Heart's day (GCatholic drops the other memorial; this offers it), and Newman, who joined the calendar after 2025's was made. The scripts and data stayed in the session's scratch folder; to check again, generate romcal's days and compare `liturgicalDay(date, 'general')` field by field.

## Steps 2 and 3: the readings, and songs for the day (done)

`readingsFor(day, data, { vigil, time })` (`readings.ts`) gives a Mass's readings as references: first reading, psalm, second reading, sequence, Gospel acclamation and Gospel, with "or" for a shorter form or a choice. Palm Sunday adds its procession Gospel. The Easter Vigil lists its seven readings, each with its psalm, then the Epistle and the Gospel.

- **Which readings.** Sundays, solemnities and feasts have their own, by the Sunday year. A weekday or memorial takes the weekday's: the Gospel every year and, in Ordinary Time, the first reading and psalm by the weekday year. A few weekdays have their own in one Sunday year (Monday of the First Week of Advent in Year A). On a memorial, the saint's own readings, or the Common they come from, are offered as "Or for Saint Agnes".
- **More than one Mass.** Christmas's four Masses are told apart by the time: the Vigil from 4 PM on the 24th, the Night from 10 PM to 5 AM, Dawn until 8 AM, then the Day. Pentecost, Saint John the Baptist, Saints Peter and Paul and the Assumption have a Vigil Mass the evening before.
- **Nigeria's own days.** Nigeria's and Africa's own celebrations have no readings in the list, so they say which Common their Mass is from: Our Lady, Queen of Nigeria from the Common of the Blessed Virgin Mary; Blessed Tansi, pastors; All Saints of Africa, holy men and women; and so on.
- **Where the references come from.** `public/liturgy/readings.json` (129 KB, 25 KB compressed) is fetched the first time a Mass is opened (`use-readings.ts`) and kept offline by the service worker. It's built by `scripts/readings/build.py` from the Tamil Catholic Lectionary's list of references (github.com/jayarathina/Tamil-Catholic-Lectionary, released into the public domain): 1,185 days, Sundays A/B/C, both weekday years, every season, the saints and the vigils, with the Tamil book names put into English. India's own saints are left out.
- **Only references.** The readings' texts (and the psalm's response) are copyrighted translations, so none are in the app.
- **Verse numbers.** These follow the original books' (as the Jerusalem Bible and RSV). A missal that counts a psalm's title as its first verse (the Grail psalms) numbers some psalm verses one higher.
- **Checked by tests.** `__tests__/readings.test.ts` checks named days (Advent 1 and 2 of Year B, Palm Sunday, Pentecost and its Vigil, Christmas's Masses, the Easter Vigil, a weekday of each year, a memorial). It also checks that every day from 2025 to 2035 has a Gospel or a Common.

**Songs for the day.** `tagsForDay` (`words.ts`) gives the song tags (`src/lib/tags.ts`) that suit the Mass: the season's (Advent, Christmas, Lent, Easter; Pentecost on Pentecost; the Easter Vigil Easter), and Marian on Our Lady's days. Ordinary Time has none. In a Catholic Mass's song order (`src/app/event/[id]/order.tsx`), the day and its readings show at the top. Adding a song, "Advent songs" (the repertoire's and the library's with the tag) come first, with those tagged for the section (Entrance, Communion…) at their top.

## Step 4: Anglican choirs (done)

The owner asked for it on 29 November 2026: "Do step 4. Use any source you can find online, but the calendar also changes every year, so I don't know how we do that." It doesn't need changing by hand.

`anglicanDay(date)` (`anglican.ts`) works out the Church of Nigeria (Anglican Communion)'s year from Easter and Advent, as `liturgicalDay` does the Catholic one. The rules come from the Church's lectionaries for 2019, 2020 and 2021 (shared by its parishes) and its calendar on anglican-nig.org.

- **The year.** It follows the Prayer Book's year:
  - Advent Sunday and Advent II to IV.
  - Christmas I and II; the Naming and Circumcision (1 January); the Epiphany (6 January, even on a Sunday).
  - Epiphany I (the Baptism of Christ) and the Sundays after it.
  - Septuagesima, Sexagesima and Quinquagesima; Ash Wednesday; Lent I to V (IV is Mothering Sunday).
  - Palm Sunday, Holy Week, Maundy Thursday, Good Friday, Easter Eve, Easter Day and Easter Week.
  - Easter I to V (V is Rogation Sunday, then the Rogation Days); Ascension Day and the Sunday after it.
  - Pentecost (Whitsunday); Trinity Sunday (Fathers' Day); the Sundays after Trinity; the Sunday next before Advent (Christ the King).
  - The Ember Days.
- **Holy days.** Its 33 holy days include the Inauguration of the Church of Nigeria with Saint Matthias (24 February), Samuel Ajayi Crowther (3 October) and All Souls. Independence Day and New Year's Eve are noted as observances.
- **When holy days move.** A holy day on a Sunday moves to the Monday, past another holy day. Saint Matthias, the Epiphany and All Saints stay on the Sunday. Those in Holy Week or Easter Week move to the Monday after Easter I, as the lectionaries printed. Every move in 2019 and 2020 comes out the same.
- **Names.** In words ("Fifth Sunday after Trinity"), with the lectionary's short name under it ("Trinity V · Green").
- **Colours.** The lectionaries' colours, with the Church's guide where it allows another: "Purple or rose" on Advent III and Mothering Sunday, "Red or black" on Good Friday, "White or gold" at Christmas, the Epiphany, Easter and Ascension. Easter Eve has none.
- **Holy Communion readings** (`anglican-readings.ts`, `public/liturgy/anglican.json`, 12 KB) are the same every year for Sundays, holy days, Holy Week, Easter Week, the Rogation Days and Christmas Eve, so they're taken by the day's name: psalm, Old Testament, Epistle, Gospel.
- **What isn't there.** Other weekdays' readings change from year to year in the Church's lectionary, as do the Ember Days', Morning and Evening Prayer's, and Independence Day's and New Year's Eve's, so the app shows none for them. Trinity XXIV to XXVI have none yet, as neither year had them. How the lectionaries were read and compared: `scripts/readings/anglican/README.md`.

**In the app**, an Anglican choir's **service** gets what a Catholic choir's Mass does, through `churchDayFor` (`church-day.ts`), which both use:

- the day under the date on the Plan screen, and the service named after it;
- the day and its Holy Communion readings on the service's page and at the top of its song order;
- songs tagged for the season first when adding a song (`anglicanTags`).

There is no Saturday-evening Vigil for Anglicans.
