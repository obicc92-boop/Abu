/**
 * A service's readings, as references: a Catholic Mass's (src/liturgy/readings.ts: first reading, psalm, second
 * reading, Gospel and the rest, with "or" for a shorter form or a choice, and on a memorial the saint's own), or an
 * Anglican service's Holy Communion readings (src/liturgy/anglican-readings.ts: psalm, Old Testament, Epistle,
 * Gospel). On a service's page and its song order, to help choose songs. Shows nothing until they've loaded, or on a
 * day that has none (an Anglican weekday).
 */
import { Text, View } from 'react-native';

import { Card, Kicker } from '@/components/ui';
import { anglicanReadings } from '@/liturgy/anglican-readings';
import type { ChurchDayView } from '@/liturgy/church-day';
import { readingsFor, type MassReadings, type Reading } from '@/liturgy/readings';
import { useAnglicanData, useReadingsData } from '@/liturgy/use-readings';
import { makeStyles } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

export function ChurchReadings({ view }: { view: ChurchDayView }) {
  const styles = useStyles();
  const catholic = useReadingsData(!!view.catholic);
  const anglican = useAnglicanData(!!view.anglican);
  let r: MassReadings | null = null;
  let kicker = 'Readings';
  if (view.catholic && catholic.data) r = readingsFor(view.catholic, catholic.data, { vigil: view.vigil, time: view.time });
  if (view.anglican && anglican.data) {
    r = { readings: anglicanReadings(view.anglican, anglican.data) };
    kicker = 'Holy Communion readings';
  }
  if (!r || (!r.readings.length && !r.saint)) return null;
  return (
    <Card>
      <Kicker>{r.mass ? `${kicker} · ${r.mass}` : kicker}</Kicker>
      <Rows readings={r.readings} />
      {r.saint ? (
        <>
          <Text style={styles.or}>Or for {r.saint.title}</Text>
          <Rows readings={r.saint.readings} />
        </>
      ) : null}
    </Card>
  );
}

function Rows({ readings }: { readings: Reading[] }) {
  const styles = useStyles();
  const own = readings.some((x) => x.part !== 'Common');
  return (
    <View style={styles.rows}>
      {readings.map((x) =>
        x.part === 'Common' ? (
          <Text key={x.part} style={styles.common}>
            {own ? 'Or from' : 'From'} the Common of {x.refs[0]}.
          </Text>
        ) : (
          <View key={x.part} style={styles.row}>
            <Text style={styles.label}>{x.label}</Text>
            <Text style={styles.ref}>{x.refs.join(' or ')}</Text>
          </View>
        ),
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  rows: { gap: 6 },
  row: { flexDirection: 'row', gap: 10 },
  label: { width: 112, fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  ref: { flex: 1, minWidth: 0, fontFamily: fonts.bold, fontSize: 14, color: colors.ink },
  common: { fontFamily: fonts.body, fontSize: 13.5, color: colors.ink },
  or: { fontFamily: fonts.heavy, fontSize: 13, color: colors.accent, marginTop: 4 },
}));
