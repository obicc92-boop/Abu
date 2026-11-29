# The Church of Nigeria's Holy Communion readings

Builds `public/liturgy/anglican.json` from the Church of Nigeria (Anglican Communion)'s yearly lectionaries, as PDFs that its parishes share. Each lectionary gives, for every day, the readings for Morning Prayer, Evening Prayer and Holy Communion, and the colour.

The lectionaries used (29 November 2026):

- 2019: `https://emmanuelrailway.wordpress.com/wp-content/uploads/2018/09/lectionary-2019.pdf`
- 2020: `https://emmanuelrailway.wordpress.com/wp-content/uploads/2019/11/lectionary-2020.pdf`
- 2021, its first months only: `https://emmanuelrailway.wordpress.com/wp-content/uploads/2020/11/2021-lectionary-november-february-1.pdf`

```sh
node items.mjs lectionary-2019.pdf items-2019.json      # every character with where it sits (from abu-app, for pdfjs-dist)
python3 -I parse.py items-2019.json 2019 > rec-2019.jsonl    # a record a day: date, names, Morning, Evening, Holy Communion, colour
python3 -I dated.py rec-2019.jsonl 2018-12-02 > dated-2019.jsonl   # its date (the year's first day is Advent Sunday)
# keys.json: anglicanDay(date) for each date, from src/liturgy/anglican.ts (bundled with esbuild and run in node)
python3 -I build.py dated-2019.jsonl dated-2020.jsonl keys.json > ../../../public/liturgy/anglican.json
```

## What the lectionaries showed

The three years were compared day by day, by the day each date is in the calendar (`anglicanDay`).

- **Sundays and holy days repeat every year.** Their Holy Communion readings are the same in 2019 and 2020: 72 of 96 alike, and the rest are misprints or parsing slips. The same holds for Holy Week, Easter Week, the Rogation Days and Christmas Eve. So these are taken by the day's name, and work for any year.
- **Other weekdays don't repeat.** 2021's match neither 2019's nor 2020's. Nor do the Ember Days' readings, or Independence Day's and New Year's Eve's (a different Gospel each year). Morning and Evening Prayer's psalms and lessons only partly repeat. None of these are in the app; they would need each year's lectionary.
- **Where the two years differ by a misprint**, the newer year's reading is taken, part by part ("Genesis 115:1-7" in 2019's Lent III is 2020's Genesis 7:17-24). `FIXES` in `build.py` holds the two days where the newer one has a slip of its own: Saint Thomas, which 2019 printed a day late, and Good Friday's Gospel.
- **Missing days.** Neither year had a Trinity XXIV, XXV or XXVI (years with an early Easter), so those Sundays have no readings yet. Another year's lectionary would fill them in.
- **The calendar's rules.** Holy days on a Sunday move to the Monday (2020: Timothy and Titus, the Presentation, Saint Luke), past another holy day (2020: Saint John to 29 December, after the Holy Innocents). Saint Matthias with the Church of Nigeria's inauguration (2019), the Epiphany (2019) and All Saints (2020) stay on the Sunday. Holy days in Holy Week or Easter Week move to the Monday after Easter I (2019: Saint Mark).
- **Colours.** The colours are those the lectionaries print, with the Church's own guide on anglican-nig.org where it allows another: rose on Advent III and Mothering Sunday, black on Good Friday.
- **Left as printed oddities.** 2019 printed Saint Thomas on 4 July and some white weekdays with no name. 2020 put September's Ember Days a week before the Wednesday after Holy Cross Day; the calendar keeps the usual rule.
