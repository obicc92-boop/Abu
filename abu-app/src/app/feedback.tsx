/**
 * Feedback on SolfaScores, in one place (the owner, 2 December 2026: "a feedback channel on the project where current
 * users like composers, arrangers, those who upload their works, can write comments and drop audio as feedback… It
 * will even help to compile the feedbacks at a place so we don't lose it when it's posted on WhatsApp"): write, or
 * record a voice note, add screenshots, and say which song it's about (from a song's page); your posts under it, newest
 * first, with the admins' replies in words or a voice note. Only its writer and the admins see a post (the owner, the
 * same day: "the feedback is only meant for the admin to see it"): an admin sees everyone's, marks one done (its writer
 * is told), and Open shows what's still to do. Server: abu-api/src/domain/feedback.ts.
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, Linking, Pressable, Text, TextInput, View } from 'react-native';

import { api, chatMediaUrl, type FeedbackPost, type FeedbackShow } from '@/api/client';
import { pickChatPhoto } from '@/chat/photo';
import type { Recording } from '@/chat/recording';
import { useRecorder } from '@/chat/use-recorder';
import { VoicePlayer } from '@/components/chat/voice-player';
import { clock } from '@/components/chat/clock';
import { CameraIcon, CheckIcon, CloseIcon } from '@/components/icons';
import { Avatar, Body, Button, Card, Chip, ErrorText, Kicker, Loading, Page, TopBar } from '@/components/ui';
import { useSession } from '@/state/session';
import { makeStyles, useColors } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

/** The lists: an admin's of everyone's, with their own as Mine; anyone else's of their own. */
const SHOWS: { show: FeedbackShow; label: string; admin?: boolean }[] = [
  { show: 'all', label: 'All' },
  { show: 'open', label: 'Open' },
  { show: 'done', label: 'Done' },
  { show: 'mine', label: 'Mine', admin: true },
];
/** What an empty list says, an admin's and anyone else's. */
const EMPTY: Record<FeedbackShow, [string, string]> = {
  all: ['No feedback yet.', 'You haven’t sent any yet.'],
  open: ['Nothing open: everything is done.', 'None of yours is waiting.'],
  done: ['None marked done yet.', 'None of yours is marked done yet.'],
  mine: ['You haven’t sent any yet.', 'You haven’t sent any yet.'],
};
const MAX_PHOTOS = 4;

/** When, for a post or reply: "just now", "5 min ago", "3 hours ago", "yesterday", "4 days ago", else the day (24-12-2026). */
export function whenText(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const mins = Math.max(0, Math.round((now.getTime() - at.getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours === 1 ? 'an hour ago' : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(at.getDate())}-${two(at.getMonth() + 1)}-${at.getFullYear()}`;
}

export default function FeedbackScreen() {
  const { song: songId, post: postId } = useLocalSearchParams<{ song?: string; post?: string }>();
  const s = useSession();
  const styles = useStyles();
  const [show, setShow] = useState<FeedbackShow>(s.admin ? 'open' : 'all');
  const posts = useInfiniteQuery({
    queryKey: ['feedback', show],
    queryFn: ({ pageParam }) => api.feedback(show, pageParam || undefined),
    initialPageParam: '',
    getNextPageParam: (last) => (last.length >= 40 ? last[last.length - 1].created_at : undefined),
    enabled: s.status === 'signedIn',
  });
  const list = posts.data?.pages.flat() ?? [];

  if (s.status !== 'signedIn') {
    return (
      <Page>
        <TopBar back title="Feedback" />
        <Body muted>Sign in to send feedback to the SolfaScores team.</Body>
        <Button label="Sign in" onPress={() => router.push('/auth')} />
      </Page>
    );
  }
  return (
    <Page>
      <TopBar back title="Feedback" subtitle={s.admin ? 'Ideas, problems and wishes, from everyone using SolfaScores' : 'Ideas, problems and wishes, for the SolfaScores team'} />
      <Composer songId={songId ?? null} />
      <Kicker>{s.admin ? 'Everyone’s feedback' : 'What you’ve sent'}</Kicker>
      <View style={styles.shows}>
        {SHOWS.filter((x) => s.admin || !x.admin).map((x) => (
          <Chip key={x.show} label={x.label} on={show === x.show} onPress={() => setShow(x.show)} />
        ))}
      </View>
      {posts.isPending ? <Loading /> : null}
      {posts.error ? <ErrorText message={posts.error.message} /> : null}
      {!posts.isPending && !list.length ? <Body muted>{EMPTY[show][s.admin ? 0 : 1]}</Body> : null}
      {list.map((p) => (
        <Post key={p.id} post={p} picked={p.id === postId} />
      ))}
      {posts.hasNextPage ? <Button label="Older feedback" kind="ghost" busy={posts.isFetchingNextPage} onPress={() => void posts.fetchNextPage()} /> : null}
    </Page>
  );
}

/** Sends up a recording, and gives its key. */
async function sendUp(rec: Recording): Promise<{ key: string; ms: number }> {
  const { key } = await api.uploadFeedbackMedia(rec.blob, rec.type);
  return { key, ms: Math.round(rec.durationMs) };
}

/** Recording a voice note, or the one recorded, ready to send. */
function VoiceNote({ recording, onRecorded, onRemove }: { recording: Recording | null; onRecorded(r: Recording): void; onRemove(): void }) {
  const styles = useStyles();
  const colors = useColors();
  const rec = useRecorder();
  const [error, setError] = useState<string | null>(null);
  // The recording's own address to play it back before it's sent (let go once it's gone).
  const local = useMemo(() => (recording ? (recording.uri ?? URL.createObjectURL(recording.blob)) : null), [recording]);
  useEffect(() => () => void (local && !recording?.uri && URL.revokeObjectURL(local)), [local, recording]);
  if (recording && local) {
    return (
      <View style={styles.recorded}>
        <View style={{ flex: 1 }}>
          <VoicePlayer localUri={local} durationMs={recording.durationMs} ink={colors.ink} track={colors.line} label="Your voice note" />
        </View>
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel="Remove the voice note" hitSlop={8}>
          <CloseIcon color={colors.muted} />
        </Pressable>
      </View>
    );
  }
  if (rec.recording) {
    return (
      <View style={styles.recording}>
        <View style={[styles.dot, { opacity: 0.5 + rec.level / 2 }]} />
        <Text style={styles.recordingText}>Recording · {clock(rec.elapsed)}</Text>
        <Button small label="Stop" onPress={() => void rec.stop().then(onRecorded).catch((e: unknown) => setError(e instanceof Error ? e.message : 'That didn’t record.'))} />
        <Button small kind="ghost" label="Cancel" onPress={() => rec.cancel()} />
      </View>
    );
  }
  if (!rec.supported) return null;
  return (
    <>
      <Pressable
        onPress={() => {
          setError(null);
          void rec.start(() => void rec.stop().then(onRecorded)).catch((e: unknown) => setError(e instanceof Error ? e.message : 'The microphone didn’t start.'));
        }}
        accessibilityRole="button"
        style={styles.tool}
      >
        <Text style={styles.toolText}>🎙 Voice note</Text>
      </Pressable>
      {error ? <ErrorText message={error} /> : null}
    </>
  );
}

/** Writing feedback: words, a voice note, photos, and the song it's about. */
function Composer({ songId }: { songId: string | null }) {
  const styles = useStyles();
  const colors = useColors();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [voice, setVoice] = useState<Recording | null>(null);
  const [photos, setPhotos] = useState<{ image: Blob; type: string; width?: number; height?: number; url: string }[]>([]);
  const [about, setAbout] = useState<string | null>(songId);
  const song = useQuery({ queryKey: ['song', about], queryFn: () => api.song(about!), enabled: !!about });
  const [photoError, setPhotoError] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: async () => {
      const v = voice ? await sendUp(voice) : null;
      const sent = [];
      for (const p of photos) sent.push({ key: (await api.uploadFeedbackMedia(p.image, p.type)).key, width: p.width, height: p.height });
      return api.postFeedback({ body: text.trim(), ...(v ? { voice_key: v.key, voice_ms: v.ms } : {}), ...(sent.length ? { photos: sent } : {}), ...(about ? { song_id: about } : {}) });
    },
    onSuccess: async () => {
      setText('');
      setVoice(null);
      setPhotos([]);
      setAbout(null);
      await queryClient.invalidateQueries({ queryKey: ['feedback'] });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    },
  });
  const empty = !text.trim() && !voice && !photos.length;
  return (
    <Card style={{ gap: 10 }}>
      <Kicker>Send feedback</Kicker>
      <TextInput
        value={text}
        onChangeText={setText}
        multiline
        maxLength={4000}
        placeholder="What would make SolfaScores better? What isn’t working? Which song has a mistake?"
        placeholderTextColor={colors.faint}
        style={[styles.box, { color: colors.ink, borderColor: colors.line }]}
      />
      {about && song.data ? (
        <View style={styles.about}>
          <Text style={styles.aboutText} numberOfLines={1}>
            About “{song.data.title}”
          </Text>
          <Pressable onPress={() => setAbout(null)} accessibilityRole="button" accessibilityLabel="Not about this song" hitSlop={8}>
            <CloseIcon color={colors.muted} size={14} />
          </Pressable>
        </View>
      ) : null}
      {photos.length ? (
        <View style={styles.photos}>
          {photos.map((p, i) => (
            <View key={p.url}>
              <Image source={{ uri: p.url }} style={styles.thumb} />
              <Pressable onPress={() => setPhotos(photos.filter((_, k) => k !== i))} accessibilityRole="button" accessibilityLabel="Remove the photo" style={styles.thumbRemove}>
                <CloseIcon color="#fff" size={12} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <VoiceNote recording={voice} onRecorded={setVoice} onRemove={() => setVoice(null)} />
      <View style={styles.tools}>
        {photos.length < MAX_PHOTOS ? (
          <Pressable
            onPress={() => {
              setPhotoError(null);
              void pickChatPhoto()
                .then((p) => p && setPhotos((was) => [...was, { ...p, url: p.uri ?? URL.createObjectURL(p.image) }]))
                .catch((e: unknown) => setPhotoError(e instanceof Error ? e.message : 'That photo didn’t open.'));
            }}
            accessibilityRole="button"
            style={[styles.tool, { flexDirection: 'row', gap: 6 }]}
          >
            <CameraIcon color={colors.ink} size={16} />
            <Text style={styles.toolText}>Screenshot or photo</Text>
          </Pressable>
        ) : null}
        <Button label="Send" busy={send.isPending} disabled={empty} onPress={() => send.mutate()} style={{ marginLeft: 'auto' }} />
      </View>
      {photoError ? <ErrorText message={photoError} /> : null}
      {send.error ? <ErrorText message={send.error.message} /> : null}
      <Text style={styles.small}>Only you and the SolfaScores team see what you send here. They reply here, and you’re told.</Text>
    </Card>
  );
}

/** One post: who and when, what it says and holds, its replies, and what can be done with it. */
function Post({ post, picked }: { post: FeedbackPost; picked: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const s = useSession();
  const queryClient = useQueryClient();
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState('');
  const [voice, setVoice] = useState<Recording | null>(null);
  const [sure, setSure] = useState(false);
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['feedback'] }), queryClient.invalidateQueries({ queryKey: ['me'] })]);
  const answer = useMutation({
    mutationFn: async () => {
      const v = voice ? await sendUp(voice) : null;
      return api.replyFeedback(post.id, { body: reply.trim(), ...(v ? { voice_key: v.key, voice_ms: v.ms } : {}) });
    },
    onSuccess: async () => {
      setReply('');
      setVoice(null);
      setReplying(false);
      await refresh();
    },
  });
  const status = useMutation({ mutationFn: (to: 'open' | 'done') => api.feedbackStatus(post.id, to), onSuccess: refresh });
  const remove = useMutation({ mutationFn: () => api.deleteFeedback(post.id), onSuccess: refresh });
  const removeReply = useMutation({ mutationFn: (id: string) => api.deleteFeedbackReply(id), onSuccess: refresh });
  const mine = post.author?.id === s.profile?.id;
  const admin = !!s.admin;
  return (
    <Card style={[{ gap: 10 }, picked && { borderWidth: 2, borderColor: colors.primary }]}>
      <View style={styles.head}>
        <Avatar name={post.author?.name ?? 'Deleted account'} photo={post.author?.avatar_key ?? null} size={34} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.name} numberOfLines={1}>
            {post.author?.name ?? 'Deleted account'}
          </Text>
          <Text style={styles.small}>{whenText(post.created_at)}</Text>
        </View>
        <View style={[styles.status, post.status === 'done' ? { backgroundColor: colors.ok } : { borderWidth: 1.5, borderColor: colors.line }]}>
          {post.status === 'done' ? <CheckIcon color="#fff" size={12} /> : null}
          <Text style={[styles.statusText, post.status === 'done' && { color: '#fff' }]}>{post.status === 'done' ? 'Done' : 'Open'}</Text>
        </View>
      </View>
      {post.song ? (
        <Pressable onPress={() => router.push(`/song/${post.song!.id}`)} accessibilityRole="link" style={styles.about}>
          <Text style={[styles.aboutText, { color: colors.link }]} numberOfLines={1}>
            About “{post.song.title}” ›
          </Text>
        </Pressable>
      ) : null}
      {post.body ? <Text style={styles.body}>{post.body}</Text> : null}
      {post.voice ? <VoicePlayer mediaKey={post.voice.key} durationMs={post.voice.ms} ink={colors.ink} track={colors.line} label={`${post.author?.name ?? 'A'} voice note`} /> : null}
      {post.photos.length ? (
        <View style={styles.photos}>
          {post.photos.map((p) => (
            <Pressable key={p.key} onPress={() => void Linking.openURL(chatMediaUrl(p.key))} accessibilityRole="imagebutton" accessibilityLabel="Open the photo">
              <Image source={{ uri: chatMediaUrl(p.key) }} style={[styles.photo, p.width && p.height ? { aspectRatio: p.width / p.height } : null]} resizeMode="cover" />
            </Pressable>
          ))}
        </View>
      ) : null}
      {post.done ? <Text style={styles.small}>Marked done by {post.done.by ?? 'an admin'} {whenText(post.done.at)}.</Text> : null}

      {post.replies.length ? (
        <View style={[styles.replies, { borderLeftColor: colors.line }]}>
          {post.replies.map((r) => (
            <View key={r.id} style={{ gap: 4 }}>
              <Text style={styles.replyHead}>
                <Text style={styles.name}>{r.author?.name ?? 'Deleted account'}</Text>
                <Text style={styles.small}>{`  ${whenText(r.created_at)}`}</Text>
              </Text>
              {r.body ? <Text style={styles.body}>{r.body}</Text> : null}
              {r.voice ? <VoicePlayer mediaKey={r.voice.key} durationMs={r.voice.ms} ink={colors.ink} track={colors.line} label="Voice reply" /> : null}
              {r.author?.id === s.profile?.id || admin ? (
                <Pressable onPress={() => removeReply.mutate(r.id)} accessibilityRole="button" hitSlop={6}>
                  <Text style={[styles.small, { color: colors.danger }]}>Delete</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      {replying ? (
        <View style={{ gap: 8 }}>
          <TextInput
            value={reply}
            onChangeText={setReply}
            multiline
            maxLength={4000}
            autoFocus
            placeholder="Your reply"
            placeholderTextColor={colors.faint}
            style={[styles.box, styles.replyBox, { color: colors.ink, borderColor: colors.line }]}
          />
          <VoiceNote recording={voice} onRecorded={setVoice} onRemove={() => setVoice(null)} />
          <View style={styles.tools}>
            <Button small label="Reply" busy={answer.isPending} disabled={!reply.trim() && !voice} onPress={() => answer.mutate()} />
            <Button small kind="ghost" label="Cancel" onPress={() => setReplying(false)} />
          </View>
          {answer.error ? <ErrorText message={answer.error.message} /> : null}
        </View>
      ) : (
        <View style={styles.actions}>
          <Pressable onPress={() => setReplying(true)} accessibilityRole="button" hitSlop={6}>
            <Text style={[styles.action, { color: colors.link }]}>Reply</Text>
          </Pressable>
          {admin ? (
            <Pressable onPress={() => status.mutate(post.status === 'done' ? 'open' : 'done')} accessibilityRole="button" hitSlop={6}>
              <Text style={[styles.action, { color: colors.link }]}>{post.status === 'done' ? 'Open again' : 'Mark done'}</Text>
            </Pressable>
          ) : null}
          {mine || admin ? (
            sure ? (
              <View style={styles.actions}>
                <Pressable onPress={() => remove.mutate()} accessibilityRole="button" hitSlop={6}>
                  <Text style={[styles.action, { color: colors.danger }]}>Delete it</Text>
                </Pressable>
                <Pressable onPress={() => setSure(false)} accessibilityRole="button" hitSlop={6}>
                  <Text style={[styles.action, { color: colors.muted }]}>Keep</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable onPress={() => setSure(true)} accessibilityRole="button" hitSlop={6}>
                <Text style={[styles.action, { color: colors.danger }]}>Delete</Text>
              </Pressable>
            )
          ) : null}
        </View>
      )}
      {status.error ? <ErrorText message={status.error.message} /> : null}
      {remove.error ? <ErrorText message={remove.error.message} /> : null}
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  shows: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  box: { minHeight: 96, borderWidth: 1.5, borderRadius: 12, padding: 12, fontFamily: fonts.body, fontSize: 15, lineHeight: 21, textAlignVertical: 'top' },
  replyBox: { minHeight: 64 },
  tools: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  tool: { borderWidth: 1.5, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 14, minHeight: 38, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', backgroundColor: colors.card },
  toolText: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.ink },
  recording: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  recordingText: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink, flex: 1 },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.danger },
  recorded: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  about: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', borderRadius: 999, backgroundColor: colors.board, paddingHorizontal: 12, paddingVertical: 6 },
  aboutText: { fontFamily: fonts.bold, fontSize: 13, color: colors.ink, flexShrink: 1 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: { width: 72, height: 72, borderRadius: 10, backgroundColor: colors.board },
  thumbRemove: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  photo: { width: 140, height: 140, borderRadius: 10, backgroundColor: colors.board },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontFamily: fonts.heavy, fontSize: 14.5, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 17, color: colors.muted },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 21, color: colors.ink },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  statusText: { fontFamily: fonts.heavy, fontSize: 12, color: colors.ink },
  replies: { gap: 12, borderLeftWidth: 3, paddingLeft: 12 },
  replyHead: { fontFamily: fonts.body },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  action: { fontFamily: fonts.bold, fontSize: 13.5 },
}));
