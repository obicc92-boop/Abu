# The Church's calendar

Asked for on 29 November 2026 by a colleague of the owner: "*For the Catholics*: let's consider automating the Sundays with the way the Church organizes her calendar together with the Gregorian calendar. E.g. next Sunday is First Sunday of Advent, Year A/B. Put into consideration also all the feasts, solemnities, optional memorials etc. The different readings and psalm… The same goes for the week days. As well as the colour of vestment." The owner said to do it in steps, one after the other: (1) the day, its rank, the year and the colour for every day; (2) the readings for Sundays and feasts, with songs suggested for the day; (3) weekday readings; then the same for Anglican choirs. The central message (a theme for each Sunday) was left out by the owner as not so important.

## Step 1: the day (done)

`liturgicalDay('2026-11-29')` gives the First Sunday of Advent: rank `sunday`, colour `purple`, season `advent`, week 1, Sunday year `B`, weekday year `I`. `massOf(date, time)` gives the Mass a service is: from 4 PM the evening before a Sunday or solemnity it's that day's (the Saturday evening Mass, Christmas Eve's Vigil Mass). Nothing is looked up and nothing is sent anywhere: Easter is calculated (the Gregorian rule), everything else follows from it and from Christmas, and the saints' days are in `saints.ts`.

- **Which celebration a day keeps** follows the Table of Liturgical Days (Universal Norms on the Liturgical Year and the Calendar, nos. 59 to 61). A solemnity that can't be kept on its day moves to the next day free of the first eight ranks (the Immaculate Conception on the Second Sunday of Advent to the Monday). Saint Joseph in Holy Week goes to the Saturday before Palm Sunday. The Annunciation in Holy Week or Easter week goes to the Monday after the Second Sunday of Easter. Saint John the Baptist goes to 23 June when the Sacred Heart or Corpus Christi takes the 24th (Rome's direction for 2022). Feasts and memorials that lose their day are left out that year. In Lent, from 17 to 24 December and in the octave of Christmas, a memorial can still be kept as an optional one (`options`). Two obligatory memorials on one day (the Immaculate Heart and Saint Anthony in 2026) keep the first and offer the second. A free Saturday in Ordinary Time offers "The Blessed Virgin Mary on Saturday".
- **Nigeria** (the default calendar):
  - The Epiphany is kept on the Sunday from 2 to 8 January. The Baptism is the Sunday after it, or the Monday when the Epiphany falls on the 7th or 8th.
  - Corpus Christi is kept on the Sunday after Trinity.
  - The Ascension stays on Thursday. GCatholic's Nigeria calendar has it there, and a Lagos parish kept it on Thursday 29 May 2025 as a holy day of obligation. The Archdiocese of Onitsha's 2026 diary has it on Sunday 17 May, so **the owner was asked which their dioceses keep**. Switching is one flag (`ascensionOnSunday`).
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

## Next steps

2. Readings for Sundays and feasts (references only: the texts of the Lectionary's translations are copyrighted), and songs suggested by their Season tags in the song order.
3. Weekday readings.
4. Anglican choirs: the Church of Nigeria's calendar and lectionary.
