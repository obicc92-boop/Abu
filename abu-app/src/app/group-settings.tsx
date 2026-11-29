/**
 * The group's details (leaders): name, church, town, what the leader is
 * called, and the song order sections (rename, reorder, add, remove). In your
 * own space, just your usual sections for setlists.
 */
import { useMutation } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { api, type MyGroup } from '@/api/client';
import { Body, Button, Card, Chip, ErrorText, Field, Kicker, Loading, Page, TopBar } from '@/components/ui';
import { GROUP_TYPES } from '@/lib/group-types';
import { useSession } from '@/state/session';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

const TITLES = ['Choirmaster', 'Choir director', 'Music director', 'Organist'];

export default function GroupSettingsScreen() {
  const s = useSession();
  if (s.status === 'signedOut') return <Redirect href="/welcome" />;
  if (!s.group) return <Loading />;
  if (s.group.role !== 'leader') {
    return (
      <Page>
        <TopBar back title="Group details" />
        <Card>
          <Body>Only a leader can change the group’s details.</Body>
        </Card>
      </Page>
    );
  }
  return <Editor key={s.group.id} group={s.group} />;
}

function Editor({ group }: { group: MyGroup }) {
  const colors = useColors();
  const styles = useStyles();
  const s = useSession();
  const [name, setName] = useState(group.name);
  const [church, setChurch] = useState(group.church);
  const [town, setTown] = useState(group.town);
  const [title, setTitle] = useState(group.leader_title);
  const [sections, setSections] = useState<string[]>(group.sections);
  const [adding, setAdding] = useState('');
  const [newCode, setNewCode] = useState(false);
  const code = useMutation({
    mutationFn: () => api.newInviteCode(group.id),
    onSuccess: async () => {
      setNewCode(false);
      await s.refresh();
    },
  });

  const personal = group.type === 'personal';
  const save = useMutation({
    mutationFn: () =>
      api.updateGroup(
        group.id,
        personal
          ? { sections: sections.map((x) => x.trim()).filter(Boolean) }
          : {
              name: name.trim(),
              church: church.trim(),
              town: town.trim(),
              leader_title: title.trim(),
              sections: sections.map((x) => x.trim()).filter(Boolean),
            },
      ),
    onSuccess: async () => {
      await s.refresh();
      if (router.canGoBack()) router.back();
      else router.replace('/group');
    },
  });

  const move = (i: number, by: -1 | 1) => {
    const to = i + by;
    if (to < 0 || to >= sections.length) return;
    const next = [...sections];
    [next[i], next[to]] = [next[to], next[i]];
    setSections(next);
  };
  const add = () => {
    const x = adding.trim();
    if (!x) return;
    setSections([...sections, x]);
    setAdding('');
  };

  return (
    <Page>
      <TopBar back title={personal ? 'Your usual sections' : 'Group details'} subtitle={personal ? 'For your setlists' : GROUP_TYPES[group.type].name} />
      {personal ? null : (
        <>
          <Card>
            <Field label="Group name" value={name} onChangeText={setName} maxLength={80} />
            <Field label="Church or place (optional)" value={church} onChangeText={setChurch} maxLength={120} placeholder="e.g. St. Mary’s Catholic Church" />
            <Field label="Town (optional)" value={town} onChangeText={setTown} maxLength={80} placeholder="e.g. Enugu" />
          </Card>

          <Card>
            <Kicker>What members call the leader</Kicker>
            <View style={styles.wrap}>
              {TITLES.map((t) => (
                <Chip key={t} label={t} on={title === t} onPress={() => setTitle(t)} />
              ))}
            </View>
            <Field label="Leader’s title" value={title} onChangeText={setTitle} maxLength={40} />
          </Card>
        </>
      )}

      {!personal && group.invite_code ? (
        <Card>
          <Kicker>Invite code</Kicker>
          <Text style={styles.small}>
            {group.invite_code}: anyone with it can join{group.requires_approval ? ' once you let them in' : ''}. If it has gone further than your group, make a new one; the old code stops working, and those already in stay in.
          </Text>
          {newCode ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button small kind="danger" label="Yes, make a new code" onPress={() => code.mutate()} busy={code.isPending} />
              <Button small kind="ghost" label="Keep this one" onPress={() => setNewCode(false)} />
            </View>
          ) : (
            <Button small kind="ghost" label="Make a new code" onPress={() => setNewCode(true)} style={{ alignSelf: 'flex-start' }} />
          )}
          {code.error ? <ErrorText message={code.error.message} /> : null}
        </Card>
      ) : null}

      <Card>
        <Kicker>Song order sections</Kicker>
        <Text style={styles.small}>In the order they usually come; each song order starts from these, and you can add others in the order itself. Renaming one doesn’t change song orders already planned.</Text>
        {sections.map((x, i) => (
          <View key={i} style={styles.section}>
            <TextInput
              value={x}
              onChangeText={(t) => setSections(sections.map((y, j) => (j === i ? t : y)))}
              maxLength={60}
              accessibilityLabel={`Section ${i + 1}`}
              style={styles.input}
            />
            <Tool label="↑" a11y={`Move ${x} up`} disabled={i === 0} onPress={() => move(i, -1)} />
            <Tool label="↓" a11y={`Move ${x} down`} disabled={i === sections.length - 1} onPress={() => move(i, 1)} />
            <Tool label="✕" a11y={`Remove ${x}`} onPress={() => setSections(sections.filter((_, j) => j !== i))} />
          </View>
        ))}
        <View style={styles.section}>
          <TextInput
            value={adding}
            onChangeText={setAdding}
            onSubmitEditing={add}
            maxLength={60}
            placeholder="Add a section, e.g. Igbo hymn"
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="New section"
            style={styles.input}
          />
          <Button small kind="ghost" label="Add" accessibilityLabel="Add section" onPress={add} disabled={!adding.trim()} />
        </View>
      </Card>

      {save.error ? <ErrorText message={save.error.message} /> : null}
      <Button label="Save" onPress={() => save.mutate()} disabled={!personal && (!name.trim() || !title.trim())} busy={save.isPending} />
    </Page>
  );
}

function Tool({ label, a11y, onPress, disabled }: { label: string; a11y: string; onPress: () => void; disabled?: boolean }) {
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y} style={[styles.tool, disabled && { opacity: 0.3 }]} hitSlop={4}>
      <Text style={styles.toolText}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  small: { fontFamily: fonts.body, fontSize: 12.5, color: colors.muted },
  section: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingHorizontal: 12,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    backgroundColor: colors.card,
    outlineColor: colors.primary,
  },
  tool: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.sand, alignItems: 'center', justifyContent: 'center' },
  toolText: { fontFamily: fonts.heavy, fontSize: 15, color: colors.ink },
}));
