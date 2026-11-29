/**
 * The Church's day for a Mass (src/liturgy): the vestments' colour as a dot, the day's name ("First Sunday of Advent"),
 * "Year B · Purple", and any saint who may be remembered instead. On the Plan screen and a Mass's page.
 */
import { Text, View } from 'react-native';

import type { LiturgicalDay } from '@/liturgy/calendar';
import { dayLine } from '@/liturgy/words';
import { makeStyles } from '@/theme/theme';
import { fonts, vestmentColors } from '@/theme/tokens';

/** `card`: on the page itself (a Mass's page), as a card; otherwise sunk into the card it's in (the Plan screen). */
export function ChurchDay({ day, vigil, card }: { day: LiturgicalDay; vigil?: boolean; card?: boolean }) {
  const styles = useStyles();
  const line = dayLine(day);
  const options = day.options.map((o) => o.title).join('; ');
  return (
    <View style={[styles.box, card && styles.card]} accessible accessibilityLabel={[vigil ? 'Vigil Mass of' : '', day.name, line, options ? `or ${options}` : ''].filter(Boolean).join('. ')}>
      <View style={styles.dots}>
        {day.colours.map((c, i) => (
          <View key={c} style={[styles.dot, i > 0 && styles.dotAfter, { backgroundColor: vestmentColors[c] }]} />
        ))}
      </View>
      <View style={styles.words}>
        {vigil ? <Text style={styles.kicker}>Vigil Mass of</Text> : null}
        <Text style={styles.name}>{day.name}</Text>
        <Text style={styles.line}>{line}</Text>
        {options ? <Text style={styles.line}>Or: {options}</Text> : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  box: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: colors.sand, borderRadius: 14, padding: 12 },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  dots: { flexDirection: 'row', paddingTop: 3 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: colors.line },
  dotAfter: { marginLeft: -5 },
  words: { flex: 1, minWidth: 0, gap: 2 },
  kicker: { fontFamily: fonts.heavy, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.accent },
  name: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  line: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
}));
