/**
 * A Mass's readings, as references (src/liturgy/readings.ts): first reading, psalm, second reading, Gospel and the
 * rest, with "or" for a shorter form or a choice; on a memorial, the saint's own readings too. On a Mass's page and
 * its song order, to help choose songs. Shows nothing until the references have loaded.
 */
import { Text, View } from 'react-native';

import { Card, Kicker } from '@/components/ui';
import type { LiturgicalDay } from '@/liturgy/calendar';
import { readingsFor, type Reading } from '@/liturgy/readings';
import { useReadingsData } from '@/liturgy/use-readings';
import { makeStyles } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

export function MassReadings({ day, vigil, time }: { day: LiturgicalDay; vigil: boolean; time: string }) {
  const styles = useStyles();
  const data = useReadingsData();
  if (!data.data) return null;
  const r = readingsFor(day, data.data, { vigil, time });
  if (!r.readings.length && !r.saint) return null;
  return (
    <Card>
      <Kicker>{r.mass ? `Readings · ${r.mass}` : 'Readings'}</Kicker>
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
