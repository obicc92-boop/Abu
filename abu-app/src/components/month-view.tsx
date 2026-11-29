/**
 * The Schedule's month view (an MVP item, 22 November 2026's to do), beside the list: the month as a calendar, Monday
 * first, each day with a dot for each service or concert (the main colour) and rehearsal (grey); today ringed. A day
 * tapped shows its events under the calendar, and for a leader "Plan on this day". ‹ › move a month; Today comes back.
 */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { GroupEvent, GroupType } from '@/api/client';
import { dayKey, fmtDate } from '@/lib/dates';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { EventCard } from './event-card';
import { ChevronIcon } from './icons';
import { Body, Button, Card } from './ui';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const HEAD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** The weeks of a month, Monday first: each a row of seven days (null outside the month). */
function weeksOf(year: number, month: number): (Date | null)[][] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = [...Array.from({ length: lead }, () => null), ...Array.from({ length: count }, (_, i) => new Date(year, month, i + 1))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

export function MonthView({ events, groupType, canPlan, personal }: { events: GroupEvent[]; groupType: GroupType; canPlan: boolean; personal: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const today = dayKey();
  const [shown, setShown] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [picked, setPicked] = useState(today);
  const byDay = useMemo(() => {
    const map = new Map<string, GroupEvent[]>();
    for (const e of events) {
      const k = dayKey(new Date(e.starts_at));
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return map;
  }, [events]);
  const weeks = weeksOf(shown.year, shown.month);
  const move = (by: number) => {
    const d = new Date(shown.year, shown.month + by, 1);
    setShown({ year: d.getFullYear(), month: d.getMonth() });
  };
  const thisMonth = shown.year === new Date().getFullYear() && shown.month === new Date().getMonth();
  const dayEvents = byDay.get(picked) ?? [];
  const pickedDate = new Date(`${picked}T12:00:00`);
  const inPast = picked < today;

  return (
    <View style={{ gap: 12 }}>
      <Card>
        <View style={styles.head}>
          <Pressable onPress={() => move(-1)} accessibilityRole="button" accessibilityLabel="The month before" hitSlop={8} style={[styles.arrow, { backgroundColor: colors.board }]}>
            <View style={{ transform: [{ rotate: '180deg' }] }}>
              <ChevronIcon color={colors.ink} />
            </View>
          </Pressable>
          <Text style={styles.month} accessibilityRole="header">
            {MONTH_NAMES[shown.month]} {shown.year}
          </Text>
          {!thisMonth ? (
            <Pressable
              onPress={() => {
                const d = new Date();
                setShown({ year: d.getFullYear(), month: d.getMonth() });
                setPicked(today);
              }}
              accessibilityRole="button"
              hitSlop={8}
              style={styles.todayPill}
            >
              <Text style={styles.todayText}>Today</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={() => move(1)} accessibilityRole="button" accessibilityLabel="The month after" hitSlop={8} style={[styles.arrow, { backgroundColor: colors.board }]}>
            <ChevronIcon color={colors.ink} />
          </Pressable>
        </View>
        <View style={styles.week}>
          {HEAD.map((h) => (
            <Text key={h} style={styles.weekday}>
              {h}
            </Text>
          ))}
        </View>
        {weeks.map((week, w) => (
          <View key={w} style={styles.week}>
            {week.map((d, i) => {
              if (!d) return <View key={i} style={styles.cell} />;
              const k = dayKey(d);
              const list = byDay.get(k) ?? [];
              const on = k === picked;
              const isToday = k === today;
              return (
                <Pressable
                  key={i}
                  onPress={() => setPicked(k)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${fmtDate(d)}${list.length ? `, ${list.length} planned` : ''}`}
                  style={styles.cell}
                >
                  <View style={[styles.day, isToday && { borderColor: colors.primary, borderWidth: 1.5 }, on && { backgroundColor: colors.ink }]}>
                    <Text style={[styles.dayText, { color: on ? colors.onInk : k < today ? colors.muted : colors.ink }]}>{d.getDate()}</Text>
                  </View>
                  <View style={styles.dots}>
                    {list.slice(0, 3).map((e) => (
                      <View key={e.id} style={[styles.dot, { backgroundColor: e.kind === 'rehearsal' ? colors.muted : colors.primary }]} />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
        <View style={styles.key}>
          <View style={[styles.dot, { backgroundColor: colors.primary }]} />
          <Text style={styles.keyText}>{personal ? 'Setlist' : 'Service or concert'}</Text>
          {!personal ? (
            <>
              <View style={[styles.dot, { backgroundColor: colors.muted, marginLeft: 10 }]} />
              <Text style={styles.keyText}>Rehearsal</Text>
            </>
          ) : null}
        </View>
      </Card>

      <Text style={styles.picked}>{picked === today ? `Today, ${fmtDate(pickedDate)}` : fmtDate(pickedDate)}</Text>
      {dayEvents.map((e) => (
        <EventCard key={e.id} event={e} groupType={groupType} muted={inPast} />
      ))}
      {!dayEvents.length ? <Body muted>Nothing planned this day.</Body> : null}
      {canPlan && !inPast ? (
        <Button small kind="ghost" label="Plan on this day" onPress={() => router.push({ pathname: '/event-editor', params: { date: picked } })} style={{ alignSelf: 'flex-start' }} />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  month: { flex: 1, fontFamily: fonts.heavy, fontSize: 17, color: colors.ink, textAlign: 'center' },
  arrow: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  todayPill: { borderRadius: 999, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 10, minHeight: 28, justifyContent: 'center' },
  todayText: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.ink },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontFamily: fonts.bold, fontSize: 11.5, color: colors.muted, paddingVertical: 4 },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 3, minHeight: 46 },
  day: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontFamily: fonts.bold, fontSize: 14 },
  dots: { flexDirection: 'row', gap: 3, height: 6, marginTop: 2 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  keyText: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  picked: { fontFamily: fonts.heavy, fontSize: 15, color: colors.ink },
}));
