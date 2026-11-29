/**
 * Plan a service, rehearsal or concert (or a setlist in your own space), or
 * change one (?id=...); ?date=2026-12-24 starts on that day (the Schedule's month view). Dates and times are picked
 * with taps; rehearsals can repeat weekly, and on other days of the week in one go (Tuesday and Saturday, say:
 * "Also on"). A Catholic choir's Mass, or an Anglican choir's service, shows
 * the Church's day for the date (src/liturgy), whose name is the title until the
 * leader types one.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { api, type EventKind, type GroupEvent } from '@/api/client';
import { ChurchDay } from '@/components/church-day';
import { Body, Button, Card, Chip, ErrorText, Field, Kicker, Loading, Page, TopBar } from '@/components/ui';
import { addDays, dayMonthYear, fmtDate, fromDayMonthYear, startOfDay } from '@/lib/dates';
import { defaultTitle, kindLabel } from '@/lib/group-types';
import { churchDayFor } from '@/liturgy/church-day';
import { useOnline } from '@/lib/online';
import { useSession } from '@/state/session';
import { makeStyles } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

const TIMES = ['07:00', '08:00', '09:00', '10:00', '12:00', '16:00', '17:00', '18:00', '19:00'];
const REPEATS = [0, 3, 7, 11];

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeLabel = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`;
};

export default function EventEditorScreen() {
  const { id, date } = useLocalSearchParams<{ id?: string; date?: string }>();
  const { status } = useSession();
  const online = useOnline();
  const existing = useQuery({ queryKey: ['event', id], queryFn: () => api.event(id!), enabled: !!id });
  if (status === 'signedOut') return <Redirect href="/welcome" />;
  // Change the latest details, not a copy saved on the phone.
  if (id && (!existing.data || (online && !existing.isFetchedAfterMount))) {
    return (
      <Page>
        <TopBar back title="Change details" />
        {existing.error ? <ErrorText message={existing.error.message} /> : <Loading />}
      </Page>
    );
  }
  return <Editor event={existing.data?.event} startDate={/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') ? date : undefined} />;
}

/** Day names, Monday first, by their number (0 Sunday). */
const WEEKDAYS: { day: number; label: string; plural: string }[] = [
  { day: 1, label: 'Mon', plural: 'Mondays' },
  { day: 2, label: 'Tue', plural: 'Tuesdays' },
  { day: 3, label: 'Wed', plural: 'Wednesdays' },
  { day: 4, label: 'Thu', plural: 'Thursdays' },
  { day: 5, label: 'Fri', plural: 'Fridays' },
  { day: 6, label: 'Sat', plural: 'Saturdays' },
  { day: 0, label: 'Sun', plural: 'Sundays' },
];

/** The next `weekday` after `from` (within its week), at the same time. */
function nextOn(from: Date, weekday: number): Date {
  const d = new Date(from);
  d.setDate(d.getDate() + (((weekday - from.getDay() + 7) % 7) || 7));
  return d;
}

function Editor({ event, startDate }: { event?: GroupEvent; startDate?: string }) {
  const styles = useStyles();
  const s = useSession();
  const queryClient = useQueryClient();
  const group = s.groups.find((g) => g.id === (event?.group_id ?? s.group?.id)) ?? s.group;
  const personal = group?.type === 'personal';
  const editing = !!event;

  const start = event ? new Date(event.starts_at) : null;
  const [kind, setKind] = useState<EventKind>(event?.kind ?? (personal ? 'service' : 'service'));
  const [title, setTitle] = useState(event?.title ?? '');
  const [titleTouched, setTitleTouched] = useState(editing);
  const [date, setDate] = useState(start ? ymd(start) : (startDate ?? ''));
  // Typed day first, as people here write dates (owner's request, 29 November 2026); `date` stays "2026-12-06".
  const [dateText, setDateText] = useState(start ? dayMonthYear(ymd(start)) : startDate ? dayMonthYear(startDate) : '');
  const chooseDate = (iso: string) => {
    setDate(iso);
    setDateText(dayMonthYear(iso));
  };
  const [time, setTime] = useState(start ? hhmm(start) : '');
  const [venue, setVenue] = useState(event?.venue ?? '');
  const [note, setNote] = useState(event?.note ?? '');
  const [repeat, setRepeat] = useState(0);
  // Rehearsals on other days of the week too (Tuesday and Saturday, say), at the same time.
  const [alsoOn, setAlsoOn] = useState<number[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const days = useMemo(() => Array.from({ length: 21 }, (_, i) => addDays(startOfDay(new Date()), i)), []);
  const when = /^\d{4}-\d{2}-\d{2}$/.test(date) && /^\d{1,2}:\d{2}$/.test(time) ? new Date(`${date}T${time.padStart(5, '0')}:00`) : null;
  // A Catholic choir's Mass or an Anglican choir's service: the Church's day for the date (a Catholic Mass from 4 PM
  // the evening before a Sunday is that Sunday's).
  const dayValid = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(new Date(`${date}T12:00:00`).getTime());
  const churchDay = dayValid ? churchDayFor(group?.type, kind, date, /^\d{1,2}:\d{2}$/.test(time) ? time.padStart(5, '0') : '') : null;
  const shownTitle = titleTouched ? title : (churchDay?.title ?? (group ? defaultTitle(group.type, kind) : ''));
  const valid = !!shownTitle.trim() && !!when && !Number.isNaN(when.getTime());
  // The other days chosen, in the first week (not the date's own day).
  const firstDay = when && !Number.isNaN(when.getTime()) ? when.getDay() : null;
  const otherDays = when && firstDay !== null ? alsoOn.filter((d) => d !== firstDay).map((d) => nextOn(when, d)) : [];
  const dayNames = firstDay === null ? [] : WEEKDAYS.filter((w) => w.day === firstDay || (alsoOn.includes(w.day) && w.day !== firstDay)).map((w) => w.plural);
  const howMany = (repeat + 1) * (1 + otherDays.length);

  const save = useMutation({
    mutationFn: async () => {
      const input = { kind, title: shownTitle.trim(), starts_at: when!.toISOString(), venue: venue.trim(), note: note.trim() };
      if (editing) return api.updateEvent(event!.id, input);
      const rehearsal = kind === 'rehearsal';
      return api.createEvent(group!.id, { ...input, repeat_weeks: rehearsal ? repeat : 0, also_at: rehearsal ? otherDays.map((d) => d.toISOString()) : [] });
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['events'] });
      await queryClient.invalidateQueries({ queryKey: ['event', saved.id] });
      // An edit goes back to the service's page under it; a new one opens its page in place of this.
      if (editing && router.canGoBack()) router.back();
      else router.replace({ pathname: '/event/[id]', params: { id: saved.id } });
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteEvent(event!.id),
    onSuccess: async () => {
      // Gone from what's kept too, and from the history: Back mustn't open it again.
      queryClient.removeQueries({ queryKey: ['event', event!.id] });
      await queryClient.invalidateQueries({ queryKey: ['events'] });
      router.dismissTo('/schedule');
    },
  });

  if (!group) return <Loading />;
  if (group.role !== 'leader') {
    return (
      <Page>
        <TopBar back title="Plan" />
        <Card>
          <Body>Only a leader can plan services and rehearsals.</Body>
        </Card>
      </Page>
    );
  }

  return (
    <Page>
      <TopBar back title={editing ? 'Change details' : personal ? 'New setlist' : 'Plan'} subtitle={personal ? undefined : group.name} />
      <Card>
        {!personal ? (
          <View style={styles.group}>
            <Text style={styles.label}>What is it?</Text>
            <View style={styles.wrap}>
              {(['service', 'rehearsal', 'concert'] as EventKind[]).map((k) => (
                <Chip key={k} label={kindLabel(group.type, k)} on={kind === k} onPress={() => setKind(k)} />
              ))}
            </View>
          </View>
        ) : null}
        <Field
          label="Title"
          value={shownTitle}
          onChangeText={(t) => {
            setTitle(t);
            setTitleTouched(true);
          }}
          placeholder={defaultTitle(group.type, kind)}
        />
      </Card>

      <Card>
        <Kicker>Date</Kicker>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {days.map((d, i) => (
            <Chip key={ymd(d)} label={i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : fmtDate(d)} on={date === ymd(d)} onPress={() => chooseDate(ymd(d))} />
          ))}
        </ScrollView>
        <Field
          label="Another date (day-month-year)"
          value={dateText}
          onChangeText={(t) => {
            setDateText(t);
            setDate(fromDayMonthYear(t));
          }}
          placeholder="24-12-2026"
          autoCapitalize="none"
          keyboardType="numbers-and-punctuation"
        />
        <Kicker>Time</Kicker>
        <View style={styles.wrap}>
          {TIMES.map((t) => (
            <Chip key={t} label={timeLabel(t)} on={time === t} onPress={() => setTime(t)} />
          ))}
        </View>
        <Field label="Another time (24-hour, e.g. 18:30)" value={time} onChangeText={setTime} placeholder="18:30" autoCapitalize="none" keyboardType="numbers-and-punctuation" />
        {when && !Number.isNaN(when.getTime()) ? (
          <Body>
            {fmtDate(when)} {when.getFullYear()} at {timeLabel(hhmm(when))}
          </Body>
        ) : null}
        {churchDay ? <ChurchDay view={churchDay} /> : null}
      </Card>

      {kind === 'rehearsal' && !editing ? (
        <Card>
          <Kicker>Repeat every week</Kicker>
          <View style={styles.wrap}>
            {REPEATS.map((r) => (
              <Chip key={r} label={r === 0 ? 'Just once' : `${r + 1} weeks`} on={repeat === r} onPress={() => setRepeat(r)} />
            ))}
          </View>
          <Kicker>Also on</Kicker>
          <View style={styles.wrap}>
            {WEEKDAYS.map((w) =>
              w.day === firstDay ? (
                <Chip key={w.day} label={w.label} on onPress={() => {}} />
              ) : (
                <Chip key={w.day} label={w.label} on={alsoOn.includes(w.day)} onPress={() => setAlsoOn(alsoOn.includes(w.day) ? alsoOn.filter((d) => d !== w.day) : [...alsoOn, w.day])} />
              ),
            )}
          </View>
          {when && firstDay !== null ? (
            <Body muted>
              {howMany === 1
                ? 'One rehearsal.'
                : `${howMany} rehearsals: ${dayNames.join(' and ')}${repeat ? ` for ${repeat + 1} weeks` : ''}, at ${timeLabel(hhmm(when))}, from ${fmtDate(when)}.`}
            </Body>
          ) : (
            <Body muted>Choose the first date and the time; then any other days of the week.</Body>
          )}
        </Card>
      ) : null}

      <Card>
        <Field label="Venue (optional)" value={venue} onChangeText={setVenue} placeholder="e.g. Parish hall" />
        <Field label="Note for members (optional)" value={note} onChangeText={setNote} multiline placeholder="e.g. Wear the green robes. Altos meet 30 minutes early." />
      </Card>

      {save.error ? <ErrorText message={save.error.message} /> : null}
      <Button label={editing ? 'Save changes' : personal ? 'Make setlist' : 'Plan it'} onPress={() => save.mutate()} disabled={!valid} busy={save.isPending} />
      {!valid ? <Body muted style={{ textAlign: 'center' }}>{!shownTitle.trim() ? 'Give it a title.' : 'Choose a date and a time.'}</Body> : null}

      {editing ? (
        confirmDelete ? (
          <Card tone="sand">
            <Body>Delete “{event!.title}” and its song order? This can’t be undone.</Body>
            {remove.error ? <ErrorText message={remove.error.message} /> : null}
            <View style={styles.wrap}>
              <Button small kind="danger" label="Yes, delete it" onPress={() => remove.mutate()} busy={remove.isPending} />
              <Button small kind="ghost" label="Keep it" onPress={() => setConfirmDelete(false)} />
            </View>
          </Card>
        ) : (
          <Button kind="danger" label="Delete" onPress={() => setConfirmDelete(true)} />
        )
      ) : null}
    </Page>
  );
}

const useStyles = makeStyles((colors) => ({
  group: { gap: 6 },
  label: { fontFamily: fonts.heavy, fontSize: 13, color: colors.muted },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { gap: 8 },
}));
