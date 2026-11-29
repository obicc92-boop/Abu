/**
 * The Church's day for a service (src/liturgy/church-day.ts): the vestments' colour as a dot, the day's name ("First
 * Sunday of Advent", "Fifth Sunday after Trinity"), the line under it ("Year B · Purple", "Trinity V · Green"), and any
 * saint who may be remembered instead or what else the day is. On the Plan screen, a service's page and its song order.
 */
import { Text, View } from 'react-native';

import type { ChurchDayView } from '@/liturgy/church-day';
import { makeStyles } from '@/theme/theme';
import { fonts, vestmentColors } from '@/theme/tokens';

/** `card`: on the page itself, as a card; otherwise sunk into the card it's in (the Plan screen). */
export function ChurchDay({ view, card }: { view: ChurchDayView; card?: boolean }) {
  const styles = useStyles();
  return (
    <View style={[styles.box, card && styles.card]} accessible accessibilityLabel={[view.vigil ? 'Vigil Mass of' : '', view.name, view.line, view.notes].filter(Boolean).join('. ')}>
      <View style={styles.dots}>
        {view.colours.map((c, i) => (
          <View key={c} style={[styles.dot, i > 0 && styles.dotAfter, { backgroundColor: vestmentColors[c] }]} />
        ))}
      </View>
      <View style={styles.words}>
        {view.vigil ? <Text style={styles.kicker}>Vigil Mass of</Text> : null}
        <Text style={styles.name}>{view.name}</Text>
        <Text style={styles.line}>{view.line}</Text>
        {view.notes ? <Text style={styles.line}>{view.notes}</Text> : null}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  box: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: colors.sand, borderRadius: 14, padding: 12 },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  dots: { flexDirection: 'row', paddingTop: 3, minWidth: 14 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: colors.line },
  dotAfter: { marginLeft: -5 },
  words: { flex: 1, minWidth: 0, gap: 2 },
  kicker: { fontFamily: fonts.heavy, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.accent },
  name: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink },
  line: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
}));
