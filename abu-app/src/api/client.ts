/**
 * The SolfaScores API (the Cloudflare Worker in ../abu-api). Every call sends the
 * session; errors come back with a message that's safe to show.
 */
import { authCookie } from '@/auth/client';

import { dayKey } from '@/lib/dates';

import type { Accompaniment } from '@/solfa';

import { API_URL, SITE_URL } from './config';

export type GroupType = 'catholic' | 'anglican' | 'pentecostal' | 'band' | 'personal';
export type Role = 'leader' | 'part_leader' | 'member';
export type MemberStatus = 'active' | 'pending';

export interface Profile {
  id: string;
  display_name: string;
  avatar_key: string | null;
}

export interface Group {
  id: string;
  name: string;
  type: GroupType;
  church: string;
  town: string;
  invite_code: string | null;
  requires_approval: boolean;
  self_check_in: boolean;
  /** Part leaders may edit song orders (leaders always can). */
  part_leaders_edit_orders: boolean;
  leader_title: string;
  sections: string[];
  parts: string[];
}

/** One of your groups, with your place in it. */
export interface MyGroup extends Group {
  role: Role;
  status: MemberStatus;
  part: string | null;
}

export interface Membership {
  group_id: string;
  user_id: string;
  role: Role;
  status: MemberStatus;
  part: string | null;
}

export interface Member extends Membership {
  display_name: string;
  /** Their profile picture, if they've put one (`avatarUrl` gives its address). */
  avatar_key: string | null;
}

export interface GroupPreview {
  id: string;
  name: string;
  type: GroupType;
  church: string;
  town: string;
  leader_name: string | null;
  members: number;
  requires_approval: boolean;
}

export interface Song {
  id: string;
  title: string;
  composer: string;
  doh: number;
  time_signature: string;
  tags: string[];
  solfa: string;
  /** Who sings it ("Choir", "Tenor solo", "Duet"…): chosen with it or worked out from its parts (src/solfa/voices.ts). */
  voices?: string | null;
  sheet_key: string | null;
  sheet_type: string | null;
  shared_by: string | null;
  shared_by_name: string | null;
  shared_from_group: string | null;
  group_name: string | null;
  /** Who can see it: whoever shared it, the group it was shared from, or everyone. */
  audience: Audience;
  /**
   * Shared with everyone: waiting for an admin, live, or not (with the admin's note); until it's live, its group (or
   * whoever shared it) sees it. null for a song not shared with everyone.
   */
  review: Review | null;
  review_note: string | null;
  /**
   * Its cover picture (colleagues' request, 25 November 2026, for a Home like a music app's): one its creator chose,
   * or one made by AI; `coverUrl` gives its address. Without one, the app draws a cover of its own.
   */
  cover_key: string | null;
  cover_source: 'upload' | 'ai' | null;
  /** After an edit that went to the group's creator to approve (the song is unchanged meanwhile): who it went to. */
  proposed?: { to: string };
  /** After a save that changed its music: how its accompaniment followed (its notes changed; corrections it played along with but not note for note). */
  accompaniment_followed?: { changed: number; left: number };
}

/** A song as Home's feed gives it: enough to draw its cover and play it straight from Home. */
export interface HomeSong {
  id: string;
  title: string;
  composer: string;
  doh: number;
  time_signature: string;
  tags: string[];
  solfa: string;
  cover_key: string | null;
  audience: Audience;
  /** Plays in the last 14 days, everyone's together. */
  plays: number;
}

export interface CoverPick {
  id: string;
  title: string;
  cover_key: string | null;
}

/** Home's feed (GET /api/home), of only the songs the viewer can see. */
export interface HomeFeed {
  /** Tags on those songs, most songs first: the chips at the top. */
  tags: { tag: string; songs: number }[];
  trending: HomeSong[];
  newest: HomeSong[];
  /** Songs you've played, most recent first (signed out: none). */
  recent: HomeSong[];
  /** Songs you haven't played yet. */
  discover: HomeSong[];
  /** Tags with a few songs each, as collections: their own cover made by AI once there is one, and songs for a collage until then. */
  collections: { tag: string; songs: number; cover_key: string | null; covers: CoverPick[] }[];
  composers: { name: string; songs: number; cover: CoverPick }[];
}

/**
 * Who can see a song (owner's request, 21 November 2026), chosen when it's saved: "Only me", "My group" (the group
 * it's shared from) or "Everyone". A song in a group's repertoire or song order is seen by that group too.
 */
export type Audience = 'me' | 'group' | 'everyone';

/**
 * An earlier version of a song (owner's yes, 21 November 2026): every save that changes a song keeps it as it was, the
 * last 20, for whoever can edit it to look at, play and bring back.
 */
export interface SongVersion {
  id: string;
  title: string;
  composer: string;
  doh: number;
  time_signature: string;
  tags: string[];
  solfa: string;
  /** When it was saved, and by whom (null when not known: saves before versions were kept). */
  saved_at: string;
  saved_by_name: string | null;
  /** When a newer save replaced it, and by whom. */
  replaced_at: string;
  replaced_by_name: string | null;
}

/** A change to a group's song, waiting for the group's creator (abu-api/src/domain/song-edits.ts). */
export interface SongEdit {
  id: string;
  song_id: string;
  proposed_by: string;
  proposed_by_name: string;
  created_at: string;
  status: 'pending' | 'approved' | 'declined';
  /** Who it waits for: the group's creator, or (a change to a song live for everyone, past them) an admin. */
  stage: 'creator' | 'admin';
  /** Who passed it on to the admins. */
  passed_by_name: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  note: string | null;
  title: string;
  composer: string;
  doh: number;
  time_signature: string;
  tags: string[];
  solfa: string;
}

export interface SongEdits {
  /** For the group's creator: every change waiting. */
  to_approve: SongEdit[];
  /** Your own change, waiting or said no to lately. */
  mine: SongEdit | null;
  /** Who puts changes in (null: nobody needs to, so changes save at once). */
  approver: string | null;
}

/** Under the bell at the top of Home (abu-api/src/alerts.ts): a notice, a song change, kept 30 days. */
export interface AlertItem {
  id: string;
  title: string;
  body: string;
  /** The app's page a tap opens. */
  url: string;
  kind: 'song' | 'notice' | 'general';
  created_at: string;
  read: boolean;
}

export interface SongInput {
  title: string;
  composer: string;
  doh: number;
  time_signature: string;
  tags: string[];
  solfa: string;
  /** Save it even though the checker found problems (the person chose "Save anyway"). */
  ignore_problems?: boolean;
  audience?: Audience;
}

/** What you can do with a song, and your own practice of it. */
export interface SongForMe {
  can_edit: boolean;
  /**
   * Who your changes go to first (the owner, 29 November 2026: "The edit should go through the group creator"): a
   * group's song is changed by the group's creator, others' changes waiting for them. null: saved at once.
   */
  edits_go_to: string | null;
  /** Your groups that have it in their repertoire (your own space = My songs). */
  in_groups: string[];
  plays: number;
  knows_part: boolean;
}

export interface SongFilters {
  query?: string;
  tag?: string;
  playable?: boolean;
}

/** A file to attach: on the web a File, on phones a local uri. */
export interface PickedFile {
  name: string;
  type: string;
  size?: number;
  uri: string;
  file?: Blob;
}

/** A scanned page: its heading, and where its lines of music are (in the picture's pixels). */
/** A line of music on a page as Claude grouped the app's rows (numbered from 0): its rows of notes with who sings each, and its rows of words. */
export interface ScanLayoutLine {
  notes: { row: number; part: string }[];
  words: number[];
}

export interface ScanPageReading {
  title: string;
  composer: string;
  key: string;
  time: string;
  /** The tempo as printed in the heading ("Larghetto, M. 79"), or "" (a Worker from before tempo may leave it out). */
  tempo?: string;
  lines: { top: number; bottom: number; left: number; right: number; parts: string[]; words: number }[];
}

/** One scanned line read into sol-fa, with the bars the reader wasn't sure of. */
export interface ScanLineReading {
  text: string;
  doubts: { part: string; bar: number }[];
  /** A new key written with the line ("F", "B♭"), if the reader saw one. */
  key?: string;
  /** The section a label written at the line's start or just above it names ("Chorus", "Verse 2"), if the reader saw one. */
  section?: string;
}

export type EventKind = 'service' | 'rehearsal' | 'concert';
export type Reply = 'going' | 'cant';

export interface GroupEvent {
  id: string;
  group_id: string;
  kind: EventKind;
  title: string;
  starts_at: string;
  venue: string;
  note: string;
  /** Number of songs in its order (in lists). */
  songs?: number;
}

export type Review = 'pending' | 'approved' | 'declined';

/* ---------- Chats (abu-api/src/domain/chats.ts) ---------- */

export type ChatKind = 'group' | 'part' | 'direct';
export type MessageKind = 'text' | 'voice' | 'singing' | 'photo';

export interface ChatSummary {
  id: string;
  kind: ChatKind;
  name: string;
  part: string | null;
  other: { id: string; name: string; avatar_key: string | null; part: string | null } | null;
  leaders_only: boolean;
  last: { sender_name: string | null; kind: MessageKind; body: string; created_at: string; deleted: boolean; mine: boolean } | null;
  unread: number;
  /** Unread messages that mention you. */
  mentioned: number;
}

export interface ChatDetails {
  id: string;
  kind: ChatKind;
  group_id: string;
  group_name: string;
  name: string;
  part: string | null;
  people: { id: string; name: string; avatar_key: string | null; part: string | null; role: Role | null }[];
  leaders_only: boolean;
  can_post: boolean;
  can_moderate: boolean;
  my_part: string | null;
}

export interface ChatMessage {
  id: string;
  chat_id: string;
  sender_id: string | null;
  sender_name: string | null;
  sender_avatar: string | null;
  kind: MessageKind;
  body: string;
  media_key: string | null;
  media_type: string | null;
  duration_ms: number | null;
  width: number | null;
  height: number | null;
  song_id: string | null;
  song_title: string | null;
  part: string | null;
  reply: { id: string; sender_name: string | null; kind: MessageKind; body: string; deleted: boolean } | null;
  reactions: { emoji: string; count: number; mine: boolean; names: string[] }[];
  /** Who it mentions, by name as it's written ("@Adaeze Obi"). */
  mentions: { id: string; name: string }[];
  created_at: string;
  edited_at: string | null;
  deleted: boolean;
  /** The phone's own id for it, when it was written offline. */
  client_id: string | null;
}

export interface NewChatMessage {
  kind?: MessageKind;
  body?: string;
  media_key?: string;
  media_type?: string;
  duration_ms?: number;
  width?: number;
  height?: number;
  song_id?: string;
  part?: string;
  reply_to?: string;
  /** People in the chat it mentions (@Name). */
  mentions?: string[];
  /** The phone's own id for a message written offline: sent twice, it's kept once. */
  client_id?: string;
}

/** A chat's file (a voice message, a recording of someone singing, a photo), served only to its members. */
export function chatMediaUrl(key: string): string {
  // A feedback post's recording or photo (src/app/feedback.tsx), under who sent it up.
  const f = key.match(/^feedback\/([^/]+)\/([^/]+)$/);
  if (f) return `${API_URL}/api/feedback-media/${encodeURIComponent(f[1])}/${f[2]}`;
  const m = key.match(/^chats\/(.+)\/([^/]+)$/);
  return m ? `${API_URL}/api/chat-media/${encodeURIComponent(m[1])}/${m[2]}` : '';
}

/** Someone who wrote feedback or a reply (null: an account since deleted). */
export interface FeedbackPerson {
  id: string;
  name: string;
  avatar_key: string | null;
}
export interface FeedbackReply {
  id: string;
  author: FeedbackPerson | null;
  body: string;
  voice: { key: string; ms: number } | null;
  created_at: string;
}
/** A feedback post (abu-api/src/domain/feedback.ts). */
export interface FeedbackPost {
  id: string;
  author: FeedbackPerson | null;
  body: string;
  voice: { key: string; ms: number } | null;
  photos: { key: string; width: number | null; height: number | null }[];
  song: { id: string; title: string } | null;
  status: 'open' | 'done';
  done: { by: string | null; at: string } | null;
  created_at: string;
  replies: FeedbackReply[];
}
export type FeedbackShow = 'all' | 'open' | 'done' | 'mine';

/** A song as the admin page lists it (no sol-fa). */
export interface AdminSong {
  id: string;
  title: string;
  composer: string;
  doh: number;
  time_signature: string;
  tags: string[];
  cover_key: string | null;
  audience: Audience;
  review: Review | null;
  review_note: string | null;
  shared_by: string | null;
  shared_by_name: string | null;
  group_name: string | null;
  created_at: string;
  updated_at: string;
  reviewed_at: string | null;
  /** Lines with the original sheet to check them against, and how many an admin has checked (abu-api/src/domain/line-checks.ts). */
  sheet_lines: number;
  lines_checked: number;
}

/** A line of a song's original sheet, for an admin to check the song's line of sol-fa against. */
/**
 * A song sung with its words (abu-api/src/domain/singing.ts): each part's recording, the tempo it was sung at, and how
 * long before beat 0 each part starts.
 */
export interface Sung {
  job: string;
  tempo: number;
  lead_in: number;
  parts: { part: string; key: string; seconds: number; bytes: number }[];
}
export type SingingStatus = 'waiting' | 'singing' | 'ready' | 'approved' | 'failed';
/** A song's singing: the recording everyone hears; for an admin, the job too (null: never asked for). */
export interface SongSinging {
  live: Sung | null;
  job?: { status: SingingStatus; note: string | null; asked_at: string; sung_at: string | null; ahead: number; sung: Sung | null } | null;
}

export interface SheetLine {
  line: number;
  /** The picture's key (lines/<song>/<file>.png): lineSheetUrl. */
  key: string;
  width: number;
  height: number;
  /** "Looks right": the line's text when it was checked (checked again if it has changed since), by whom, when. */
  checked: { text: string; by: string | null; at: string } | null;
  /** Where its bars and each voice's staff are in the picture, in its pixels (the library's lines). */
  layout?: { bars: [number, number][]; staves?: Record<string, [number, number]> };
}

/** A change to a song live for everyone, waiting for an admin (abu-api/src/domain/song-edits.ts). */
export interface AdminChange {
  /** The change's id (open it at /song-change). */
  id: string;
  song_id: string;
  song_title: string;
  proposed_by_name: string;
  passed_by_name: string | null;
  created_at: string;
  passed_at: string | null;
}

export interface AdminQueue {
  waiting: AdminSong[];
  /** Changes to live songs, waiting for an admin; the song as it was is live meanwhile. */
  changes: AdminChange[];
  yours: AdminSong[];
  declined: AdminSong[];
  live: AdminSong[];
  kept: AdminSong[];
}

export interface OrderItem {
  id: string;
  event_id: string;
  position: number;
  section: string;
  song_id: string;
  note: string;
  title: string;
  composer: string;
  doh: number;
  time_signature: string;
  playable: boolean;
}

export interface EventDetails {
  event: GroupEvent;
  items: OrderItem[];
  my_reply: Reply | null;
  /** Why you can't come, as you wrote it (with "I won't attend" only). */
  my_reason: string | null;
  replies: { going: number; cant: number };
  my_role: Role;
  my_part: string | null;
  /** Your own attendance mark, once you're marked or checked in. */
  my_attendance: AttendanceStatus | null;
  /** Whether members check themselves in with a code in this group. */
  self_check_in: boolean;
  /** You may change the song order: leaders, and part leaders when the leader allows it. */
  can_edit_order: boolean;
}

export type AttendanceStatus = 'present' | 'absent' | 'excused';

/** One person on the register for a service or rehearsal. */
export interface SheetRow {
  user_id: string;
  display_name: string;
  avatar_key: string | null;
  part: string | null;
  role: Role;
  reply: Reply | null;
  /** Why they can't come, where you may read it (a leader anyone's, a part leader their own part's). */
  reason: string | null;
  /** null until someone marks them. */
  status: AttendanceStatus | null;
  self_check_in: boolean;
  /** You may mark them (part leaders: only their own part). */
  can_mark: boolean;
}

export interface Tally {
  present: number;
  absent: number;
  excused: number;
  /** Present out of present and absent, in %; null before anyone is marked. */
  rate: number | null;
}

export interface AttendanceReport {
  from: string;
  to: string;
  tz: number;
  events: { id: string; kind: EventKind; title: string; starts_at: string; marked: number }[];
  members: (Tally & { user_id: string; display_name: string; part: string | null; role: Role; marks: Record<string, AttendanceStatus | null> })[];
  parts: (Tally & { part: string; members: number })[];
  months: (Tally & { month: string; events: number })[];
  overall: Tally;
}

export type CheckInResult = 'present' | 'wrong_code' | 'locked';

export type TodoKind = 'unmarked' | 'no_replies' | 'no_songs' | 'no_solfa' | 'waiting' | 'edits';

/** Something waiting for a leader (or a part leader, for their part). */
export interface TodoItem {
  kind: TodoKind;
  count: number;
  event_id?: string;
  event_title?: string;
  event_kind?: EventKind;
  starts_at?: string;
  song_id?: string;
  song_title?: string;
}

export interface Notice {
  id: string;
  group_id: string;
  author_id: string | null;
  author_name: string | null;
  body: string;
  /** The part it's for ("T"), or null for everyone. */
  part: string | null;
  pinned: boolean;
  created_at: string;
}

/** Your own practice week, private to you. */
export interface PracticeSummary {
  week_plays: number;
  week_days: number;
  /** Days in a row up to today (or yesterday, until today is over). */
  streak: number;
  songs_known: number;
  songs_practised: number;
}

export interface EventInput {
  kind: EventKind;
  title: string;
  starts_at: string;
  venue?: string;
  note?: string;
}

export interface PartReadiness {
  part: string;
  members: number;
  ready: number;
  plays: number;
}

export interface Practice {
  song_id: string;
  plays: number;
  knows_part: boolean;
  last_played_at: string | null;
  title: string;
  composer: string;
  doh: number;
  time_signature: string;
  playable: boolean;
  /** Its cover picture's key, and who sings it. Absent from practice kept offline before 5 December 2026. */
  cover_key?: string | null;
  voices?: string | null;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const cookie = await authCookie();
  if (cookie) headers.set('Cookie', cookie);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, { ...init, headers, credentials: 'include' });
  } catch {
    throw new ApiError(0, 'No connection. Check your data or Wi-Fi and try again.');
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, body.error ?? 'Something went wrong. Try again.');
  return body as T;
}

const json = (method: string, data: unknown): RequestInit => ({ method, body: JSON.stringify(data) });

export const api = {
  me: () => request<{ profile: Profile; groups: MyGroup[]; admin: { waiting: number; feedback?: number } | null }>('/me'),
  /** Feedback on SolfaScores: everyone's posts, newest first (or only those open, done, or yours). */
  feedback: (show: FeedbackShow, before?: string) => request<FeedbackPost[]>(`/feedback?show=${show}${before ? `&before=${encodeURIComponent(before)}` : ''}`),
  postFeedback: (data: { body: string; voice_key?: string; voice_ms?: number; photos?: { key: string; width?: number; height?: number }[]; song_id?: string }) =>
    request<FeedbackPost>('/feedback', json('POST', data)),
  replyFeedback: (id: string, data: { body: string; voice_key?: string; voice_ms?: number }) => request<FeedbackPost>(`/feedback/${id}/replies`, json('POST', data)),
  /** An admin's done, or open again. */
  feedbackStatus: (id: string, status: 'open' | 'done') => request<FeedbackPost>(`/feedback/${id}/status`, json('POST', { status })),
  deleteFeedback: (id: string) => request<{ ok: true }>(`/feedback/${id}`, { method: 'DELETE' }),
  deleteFeedbackReply: (id: string) => request<{ ok: true }>(`/feedback/replies/${id}`, { method: 'DELETE' }),
  /** A recording or photo for a post or reply, before it's sent. */
  uploadFeedbackMedia: (file: Blob, type: string) => request<{ key: string; type: string }>('/feedback/media', { method: 'POST', body: file, headers: { 'Content-Type': type } }),
  /** A group's chats for you: its group chat, your part's (a leader, every part's), your direct chats. */
  chats: (groupId: string) => request<ChatSummary[]>(`/chats?group=${encodeURIComponent(groupId)}`),
  chat: (chatId: string) => request<ChatDetails>(`/chats/${encodeURIComponent(chatId)}`),
  /** Newest first: before a message's time (older ones), or after one (newer), else the newest. */
  messages: (chatId: string, at: { before?: string; after?: string } = {}) =>
    request<ChatMessage[]>(`/chats/${encodeURIComponent(chatId)}/messages${at.before ? `?before=${encodeURIComponent(at.before)}` : at.after ? `?after=${encodeURIComponent(at.after)}` : ''}`),
  message: (messageId: string) => request<ChatMessage>(`/messages/${messageId}`),
  /** Your own message's words, edited, and who it mentions. */
  editMessage: (messageId: string, body: string, mentions: string[]) => request<ChatMessage>(`/messages/${messageId}`, json('PATCH', { body, mentions })),
  sendMessage: (chatId: string, message: NewChatMessage) => request<ChatMessage>(`/chats/${encodeURIComponent(chatId)}/messages`, json('POST', message)),
  /** A voice message, a recording or a photo, before the message that sends it. */
  uploadChatMedia: (chatId: string, file: Blob, type: string) =>
    request<{ key: string; type: string }>(`/chats/${encodeURIComponent(chatId)}/media`, { method: 'POST', body: file, headers: { 'Content-Type': type } }),
  markRead: (chatId: string) => request<{ ok: true }>(`/chats/${encodeURIComponent(chatId)}/read`, { method: 'POST' }),
  setLeadersOnly: (chatId: string, on: boolean) => request<{ ok: true }>(`/chats/${encodeURIComponent(chatId)}`, json('PATCH', { leaders_only: on })),
  react: (messageId: string, emoji: string | null) => request<ChatMessage>(`/messages/${messageId}/reaction`, json('PUT', { emoji })),
  deleteMessage: (messageId: string) => request<{ ok: true }>(`/messages/${messageId}`, { method: 'DELETE' }),
  unread: () => request<{ total: number }>('/chats/unread'),
  pushKey: () => request<{ key: string | null; on: boolean }>('/push/key'),
  pushSubscribe: (endpoint: string) => request<{ ok: true }>('/push/subscribe', json('POST', { endpoint })),
  /** Phones' own app: its Expo push token. */
  pushSubscribeExpo: (token: string) => request<{ ok: true }>('/push/subscribe', json('POST', { expo_token: token })),
  pushUnsubscribeExpo: (token: string) => request<{ ok: true }>('/push/subscribe', json('DELETE', { expo_token: token })),
  pushUnsubscribe: (endpoint: string) => request<{ ok: true }>('/push/subscribe', json('DELETE', { endpoint })),
  /** The admin page (admins only): songs waiting, your own not live, said no to, live, and others' kept ones. */
  adminSongs: () => request<AdminQueue>('/admin/songs'),
  /** Live for everyone: a song shared with everyone, or your own. */
  /**
   * Live for everyone. From Check the whole sheet, `whole`: every line (and the verses after the first, line 0) checked
   * at once first, each as its text is now (wholeChecks in src/lib/song-pieces.ts), and the accompaniment too.
   */
  /** A song sung with its words: the recording to play, and for an admin where its singing has got to. */
  songSinging: (id: string) => request<SongSinging>(`/songs/${encodeURIComponent(id)}/singing`),
  /** An admin: sing it (again), with a note on what to do better. */
  askToSing: (id: string, note?: string | null) => request<{ ok: true }>(`/admin/songs/${encodeURIComponent(id)}/singing`, json('POST', { note: note ?? null })),
  /** An admin: the singing waiting for a check is the one everyone hears. */
  approveSinging: (id: string) => request<{ ok: true }>(`/admin/songs/${encodeURIComponent(id)}/singing/approve`, { method: 'POST' }),
  /** An admin: songs being sung, waiting, sung and waiting for a check, or that couldn't be. */
  singingQueue: () => request<{ song_id: string; title: string; status: SingingStatus; note: string | null; asked_at: string; sung_at: string | null }[]>('/admin/singing'),
  approveSong: (songId: string, whole?: { line: number; text: string }[]) =>
    request<{ ok: true }>(`/admin/songs/${songId}/approve`, whole ? json('POST', { whole }) : { method: 'POST' }),
  /** Not live: said no to, or taken down, with a note for whoever shared it. */
  declineSong: (songId: string, note: string | null) => request<{ ok: true }>(`/admin/songs/${songId}/decline`, json('POST', { note })),
  /** A song's original sheet line by line, with the admin's checks, and the check on its verses after the first (admins only). */
  sheetLines: (songId: string) => request<{ lines: SheetLine[]; verses: SheetLine['checked'] }>(`/admin/songs/${songId}/lines`),
  /** "Looks right" on a line, as its text is now (line 0: the song's verses after the first, its [Verses] block). */
  checkSheetLine: (songId: string, line: number, text: string) => request<{ ok: true }>(`/admin/songs/${songId}/lines/${line}/check`, json('POST', { text })),
  uncheckSheetLine: (songId: string, line: number) => request<{ ok: true }>(`/admin/songs/${songId}/lines/${line}/check`, { method: 'DELETE' }),
  updateMe: (patch: { display_name: string }) => request<Profile>('/me', json('PATCH', patch)),
  /** Deletes your account for good, with your password (abu-api/src/domain/account.ts). */
  deleteAccount: (password: string) => request<{ ok: true }>('/me/delete', json('POST', { password })),
  /** Your profile picture: a small square JPEG (src/lib/avatar-photo.ts), or taken away. */
  setAvatar: (image: Blob, type: string) => request<Profile>('/me/avatar', { method: 'PUT', body: image, headers: { 'Content-Type': type } }),
  removeAvatar: () => request<Profile>('/me/avatar', { method: 'DELETE' }),

  createGroup: (input: { name: string; type: Exclude<GroupType, 'personal'>; church?: string; town?: string; part?: string | null }) =>
    request<Group>('/groups', json('POST', input)),
  preview: (code: string) => request<GroupPreview>(`/groups/preview/${encodeURIComponent(code.trim())}`),
  join: (code: string, part: string | null) => request<Membership>('/groups/join', json('POST', { code, part })),
  updateGroup: (groupId: string, patch: Partial<Pick<Group, 'name' | 'church' | 'town' | 'requires_approval' | 'self_check_in' | 'part_leaders_edit_orders' | 'leader_title' | 'sections'>>) =>
    request<Group>(`/groups/${groupId}`, json('PATCH', patch)),
  /** A new invite code (leaders): the old one stops working. */
  newInviteCode: (groupId: string) => request<Group>(`/groups/${groupId}/invite-code`, { method: 'POST' }),
  members: (groupId: string) => request<Member[]>(`/groups/${groupId}/members`),
  approve: (groupId: string, userId: string) => request<{ ok: true }>(`/groups/${groupId}/members/${userId}/approve`, { method: 'POST' }),
  updateMember: (groupId: string, userId: string, patch: { role?: Role; part?: string | null }) =>
    request<{ ok: true }>(`/groups/${groupId}/members/${userId}`, json('PATCH', patch)),
  removeMember: (groupId: string, userId: string) => request<{ ok: true }>(`/groups/${groupId}/members/${userId}`, { method: 'DELETE' }),

  songs: (f: SongFilters = {}) => {
    const q = new URLSearchParams();
    if (f.query?.trim()) q.set('q', f.query.trim());
    if (f.tag) q.set('tag', f.tag);
    if (f.playable) q.set('playable', '1');
    const qs = q.toString();
    return request<Song[]>(`/songs${qs ? `?${qs}` : ''}`);
  },
  song: (id: string) => request<Song>(`/songs/${encodeURIComponent(id)}`),
  songForMe: (id: string) => request<SongForMe>(`/songs/${encodeURIComponent(id)}/me`),
  shareSong: (input: SongInput & { shared_from_group: string | null }) => request<Song>('/songs', json('POST', input)),
  editSong: (id: string, patch: Partial<SongInput>) => request<Song>(`/songs/${id}`, json('PATCH', patch)),
  deleteSong: (id: string) => request<{ ok: true }>(`/songs/${id}`, { method: 'DELETE' }),
  songVersions: (id: string) => request<SongVersion[]>(`/songs/${encodeURIComponent(id)}/versions`),
  alerts: () => request<{ alerts: AlertItem[]; unread: number }>('/alerts'),
  readAlerts: () => request<{ ok: true }>('/alerts/read', { method: 'POST' }),
  songEdits: (id: string) => request<SongEdits>(`/songs/${encodeURIComponent(id)}/edits`),
  approveSongEdit: (editId: string) => request<Song>(`/song-edits/${editId}/approve`, { method: 'POST' }),
  declineSongEdit: (editId: string, note: string) => request<{ ok: true }>(`/song-edits/${editId}/decline`, json('POST', { note })),
  withdrawSongEdit: (editId: string) => request<{ ok: true }>(`/song-edits/${editId}`, { method: 'DELETE' }),
  bringBackVersion: (id: string, versionId: string) =>
    request<Song>(`/songs/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/bring-back`, { method: 'POST' }),
  attachSheet: async (id: string, picked: PickedFile) => {
    const body = picked.file ?? (await (await fetch(picked.uri)).blob());
    return request<Song>(`/songs/${id}/sheet`, { method: 'PUT', body, headers: { 'Content-Type': picked.type } });
  },
  removeSheet: (id: string) => request<Song>(`/songs/${id}/sheet`, { method: 'DELETE' }),
  /** The pictures of a song's original sheet, line by line (For the pianist): lineSheetUrl(key). */
  songLines: (id: string) => request<{ line: number; key: string; width: number; height: number }[]>(`/songs/${encodeURIComponent(id)}/lines`),
  /** A song's accompaniment (src/solfa/accompaniment.ts); null when it has none. */
  accompaniment: async (id: string): Promise<(Accompaniment & { checked: boolean }) | null> => {
    try {
      return await request<Accompaniment & { checked: boolean }>(`/songs/${encodeURIComponent(id)}/accompaniment`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  },
  /** Keeps a song's accompaniment (a MusicXML file's piano, as the song is saved). */
  putAccompaniment: (id: string, acc: Accompaniment) => request<{ ok: true }>(`/songs/${encodeURIComponent(id)}/accompaniment`, json('PUT', acc)),
  /** Takes a song's accompaniment off (an admin's "Turn it off"). */
  removeAccompaniment: (id: string) => request<{ ok: true }>(`/songs/${encodeURIComponent(id)}/accompaniment`, { method: 'DELETE' }),
  /** An admin's "Sounds right" on a song's accompaniment, or taken back. */
  checkAccompaniment: (id: string, ok: boolean) => request<{ ok: true }>(`/admin/songs/${encodeURIComponent(id)}/accompaniment/check`, { method: ok ? 'POST' : 'DELETE' }),
  /** A scanned song's line picture (line counted from 1, in the song's order), put as the song is saved. */
  putSheetLine: (id: string, line: number, picture: { blob: Blob; width: number; height: number }, kind: 'hand' | 'typed' | 'staff' | null) =>
    request<{ ok: true }>(
      `/songs/${encodeURIComponent(id)}/lines/${line}?width=${Math.round(picture.width)}&height=${Math.round(picture.height)}${kind ? `&kind=${kind}` : ''}`,
      { method: 'PUT', body: picture.blob, headers: { 'Content-Type': picture.blob.type || 'image/jpeg' } },
    ),
  /** Home's feed, of every song or of one tag's (a chip at the top). */
  home: (tag?: string | null) => request<HomeFeed>(`/home${tag ? `?tag=${encodeURIComponent(tag)}` : ''}`),
  /** A song's cover: a square JPEG chosen from the phone (src/lib/avatar-photo.ts), one made by AI, or taken away. */
  setCover: (id: string, image: Blob, type: string) => request<Song>(`/songs/${encodeURIComponent(id)}/cover`, { method: 'PUT', body: image, headers: { 'Content-Type': type } }),
  makeCover: (id: string, idea?: string) => request<Song>(`/songs/${encodeURIComponent(id)}/cover/make`, json('POST', idea?.trim() ? { idea: idea.trim() } : {})),
  removeCover: (id: string) => request<Song>(`/songs/${encodeURIComponent(id)}/cover`, { method: 'DELETE' }),
  /** Scanning a sheet: find the lines of music on a page (a JPEG, with its size in pixels). */
  scanPage: (image: Blob, width: number, height: number) =>
    request<ScanPageReading>(`/scan/page?w=${Math.round(width)}&h=${Math.round(height)}`, { method: 'POST', body: image, headers: { 'Content-Type': 'image/jpeg' } }),
  /**
   * How a page's rows make lines of music, judged by Claude: `image` is the page with the app's rows boxed and
   * numbered (a base64 JPEG), `rows` each row's place in it and what the app read there. Null lines: keep the app's.
   */
  scanLayout: (image: string, rows: { top: number; bottom: number; text: string }[]) =>
    request<{ lines: ScanLayoutLine[] | null }>('/scan/layout', json('POST', { image, rows })),
  /** Read one line of music (a JPEG) into sol-fa. */
  scanLine: (image: Blob, o: { parts: string[]; time?: string; key?: string }) => {
    const q = new URLSearchParams({ parts: o.parts.join(',') });
    if (o.time) q.set('time', o.time);
    if (o.key) q.set('key', o.key);
    return request<ScanLineReading>(`/scan/line?${q}`, { method: 'POST', body: image, headers: { 'Content-Type': 'image/jpeg' } });
  },
  /** Haiku checks the reading SolfaScores' own model made of a line (a JPEG), fixing what it got wrong. */
  scanCheck: (image: Blob, o: { parts: string[]; time?: string; key?: string; draft: string }) => {
    const q = new URLSearchParams({ parts: o.parts.join(','), draft: o.draft });
    if (o.time) q.set('time', o.time);
    if (o.key) q.set('key', o.key);
    return request<ScanLineReading>(`/scan/check?${q}`, { method: 'POST', body: image, headers: { 'Content-Type': 'image/jpeg' } });
  },
  /** Cloudflare's reader corrects a line SolfaScores' own model read that fails the checker (a JPEG of the line). */
  scanFix: (image: Blob, o: { parts: string[]; time?: string; key?: string; draft: string }) => {
    const q = new URLSearchParams({ parts: o.parts.join(','), draft: o.draft });
    if (o.time) q.set('time', o.time);
    if (o.key) q.set('key', o.key);
    return request<ScanLineReading>(`/scan/fix?${q}`, { method: 'POST', body: image, headers: { 'Content-Type': 'image/jpeg' } });
  },
  /** Cloudflare's reader reads a row of words (a JPEG of the row). */
  scanWords: (image: Blob) => request<{ words: string }>('/scan/words', { method: 'POST', body: image, headers: { 'Content-Type': 'image/jpeg' } }),
  /**
   * Opus copies a line's words (a JPEG), each part's, given its notes as read (`after` is the part's place), and a
   * new key written with it; with `marks`, the rows of notes back too, with the marks and slurs printed with them.
   */
  scanLineWords: (image: Blob, o: { parts: string[]; notes: string; marks?: boolean }) => {
    const q = new URLSearchParams({ parts: o.parts.join(','), notes: o.notes });
    if (o.marks) q.set('marks', '1');
    return request<{ words: { after: number; text: string }[]; key?: string; section?: string; notes?: string }>(`/scan/line-words?${q}`, { method: 'POST', body: image, headers: { 'Content-Type': 'image/jpeg' } });
  },
  /** A line's rows (`notes`) back with the marks and slurs printed with them (a JPEG of the line): Cloudflare's reader, or Claude's with `by: 'claude'`. */
  scanMarks: (image: Blob, o: { parts: string[]; notes: string; by: 'cloudflare' | 'claude' }) => {
    const q = new URLSearchParams({ parts: o.parts.join(','), notes: o.notes, by: o.by });
    return request<{ text: string }>(`/scan/marks?${q}`, { method: 'POST', body: image, headers: { 'Content-Type': 'image/jpeg' } });
  },
  /** The sheet's title, composer, key and time, from a picture of the top of its first page (Cloudflare's reader); "" where none was found. */
  scanHeading: (image: Blob) =>
    request<{ title: string; composer: string; key: string; time: string; tempo?: string }>('/scan/heading', { method: 'POST', body: image, headers: { 'Content-Type': 'image/jpeg' } }),
  /** Today's allowance, and which AI readers the Worker has (the app tries Cloudflare's, then Claude). */
  scanAllowance: () => request<{ pages: number; lines: number; readers?: { cloudflare: boolean; anthropic: boolean } }>('/scan/allowance'),
  /** One play-through, on today's date on this phone (for the week and streak on Me). */
  recordPlay: (id: string, day = dayKey()) => request<{ plays: number }>(`/songs/${id}/plays`, json('POST', { day })),
  practiceSummary: () => request<PracticeSummary>(`/me/practice/summary?today=${dayKey()}`),

  notices: (groupId: string) => request<Notice[]>(`/groups/${groupId}/notices`),
  postNotice: (groupId: string, body: string, part: string | null) => request<Notice>(`/groups/${groupId}/notices`, json('POST', { body, part })),
  pinNotice: (noticeId: string, pinned: boolean) => request<{ ok: true }>(`/notices/${noticeId}/pin`, json('PUT', { pinned })),
  deleteNotice: (noticeId: string) => request<{ ok: true }>(`/notices/${noticeId}`, { method: 'DELETE' }),
  setKnowsPart: (id: string, knows: boolean) => request<{ ok: true }>(`/songs/${id}/knows`, json('PUT', { knows })),

  myPractice: () => request<Practice[]>('/me/practice'),

  events: (groupId: string, range: { from?: string; to?: string } = {}) => {
    const q = new URLSearchParams();
    if (range.from) q.set('from', range.from);
    if (range.to) q.set('to', range.to);
    const qs = q.toString();
    return request<GroupEvent[]>(`/groups/${groupId}/events${qs ? `?${qs}` : ''}`);
  },
  /** `also_at`: the other days of its first week (rehearsals on two days a week), each repeated as the first. */
  createEvent: (groupId: string, input: EventInput & { repeat_weeks?: number; also_at?: string[] }) => request<GroupEvent>(`/groups/${groupId}/events`, json('POST', input)),
  songHistory: (groupId: string) => request<{ song_id: string; last_sung_at: string; times: number }[]>(`/groups/${groupId}/song-history`),
  event: (eventId: string) => request<EventDetails>(`/events/${eventId}`),
  updateEvent: (eventId: string, patch: Partial<EventInput>) => request<GroupEvent>(`/events/${eventId}`, json('PATCH', patch)),
  deleteEvent: (eventId: string) => request<{ ok: true }>(`/events/${eventId}`, { method: 'DELETE' }),
  addToOrder: (eventId: string, songId: string, section: string) => request<OrderItem>(`/events/${eventId}/items`, json('POST', { song_id: songId, section })),
  removeFromOrder: (eventId: string, itemId: string) => request<{ ok: true }>(`/events/${eventId}/items/${itemId}`, { method: 'DELETE' }),
  setOrder: (eventId: string, items: { id: string; section: string }[]) => request<OrderItem[]>(`/events/${eventId}/order`, json('PUT', { items })),
  copyOrder: (eventId: string, fromEventId: string) => request<OrderItem[]>(`/events/${eventId}/copy-order`, json('POST', { from_event_id: fromEventId })),
  /** Your reply; with "cant", why (`reason`: text, or null to take it away; left out, the one written before stays). */
  reply: (eventId: string, status: Reply, reason?: string | null) => request<{ ok: true }>(`/events/${eventId}/reply`, json('PUT', reason === undefined ? { status } : { status, reason })),
  /** Who replied what; `reason` only where you may read it (yours, a leader anyone's, a part leader their part's). */
  replies: (eventId: string) => request<{ user_id: string; status: Reply; display_name: string; part: string | null; reason: string | null }[]>(`/events/${eventId}/replies`),
  readiness: (eventId: string) => request<PartReadiness[]>(`/events/${eventId}/readiness`),
  todo: (groupId: string) => request<TodoItem[]>(`/groups/${groupId}/todo`),

  attendance: (eventId: string) => request<SheetRow[]>(`/events/${eventId}/attendance`),
  mark: (eventId: string, userId: string, status: AttendanceStatus) => request<{ ok: true }>(`/events/${eventId}/attendance/${userId}`, json('PUT', { status })),
  markRest: (eventId: string, status: 'present' | 'absent') => request<{ marked: number }>(`/events/${eventId}/attendance/rest`, json('POST', { status })),
  checkInCode: (eventId: string) => request<{ code: string }>(`/events/${eventId}/check-in-code`),
  checkIn: (eventId: string, code: string) => request<{ result: CheckInResult }>(`/events/${eventId}/check-in`, json('POST', { code })),
  myAttendance: (groupId: string) => request<Tally>(`/groups/${groupId}/my-attendance`),
  attendanceReport: (groupId: string, range: { from?: string; to?: string } = {}) => request<AttendanceReport>(`/groups/${groupId}/attendance${rangeQuery(range)}`),

  repertoire: (groupId: string) => request<Song[]>(`/groups/${groupId}/repertoire`),
  addToRepertoire: (groupId: string, songId: string) => request<{ ok: true }>(`/groups/${groupId}/repertoire`, json('POST', { song_id: songId })),
  removeFromRepertoire: (groupId: string, songId: string) => request<{ ok: true }>(`/groups/${groupId}/repertoire/${songId}`, { method: 'DELETE' }),
};

/** A report's range, plus this phone's time zone so dates and months match its calendar. */
function rangeQuery(range: { from?: string; to?: string }): string {
  const q = new URLSearchParams();
  if (range.from) q.set('from', range.from);
  if (range.to) q.set('to', range.to);
  q.set('tz', String(new Date().getTimezoneOffset()));
  const qs = q.toString();
  return qs ? `?${qs}` : '';
}

/** The attendance register as a spreadsheet (CSV) to download; it uses the signed-in session. */
export function attendanceCsvUrl(groupId: string, range: { from?: string; to?: string } = {}): string {
  return `${API_URL}/api/groups/${groupId}/attendance.csv${rangeQuery(range)}`;
}

/** Where the original sheet can be opened (whoever can see the song; on the web the sign-in goes with it). */
export function sheetUrl(songId: string): string {
  return `${API_URL}/api/songs/${encodeURIComponent(songId)}/sheet`;
}

/** A link to a song's page, for sharing. */
/** A link to a service or rehearsal's page, for WhatsApp. */
export function eventLink(eventId: string): string {
  return `${SITE_URL}/event/${encodeURIComponent(eventId)}`;
}

/** Opens WhatsApp (or its website) with a message ready to send to a chat. */
export function whatsappUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function songLink(songId: string): string {
  return `${SITE_URL}/song/${encodeURIComponent(songId)}`;
}

/** A link that opens the join screen with the code filled in. */
export function inviteLink(code: string): string {
  return `${SITE_URL}/join?code=${code}`;
}

/** The ready-made WhatsApp message for inviting members. */
export function inviteMessage(groupName: string, code: string): string {
  return `Join ${groupName} on SolfaScores to learn your part and see our song orders. Open ${inviteLink(code)} or enter the code ${code}.`;
}

/** A profile picture's address, from its key (avatars/<person>/<picture>.jpg); null without one. */
export const avatarUrl = (key: string | null | undefined): string | null => (key ? `${API_URL}/api/${key}` : null);

/** A line of a song's original sheet, from its key (lines/<song>/<picture>.png). */
export const lineSheetUrl = (key: string): string => `${API_URL}/api/${key}`;

/** A part of a song sung with its words, by its key (singing/<song>/<job>/<part>.m4a). */
export const singingUrl = (key: string): string => `${API_URL}/api/${key}`;

/** A song's cover picture's address, from its key (covers/<song>/<picture>.jpg); null without one. */
export const coverUrl = (key: string | null | undefined): string | null => (key ? `${API_URL}/api/${key}` : null);
