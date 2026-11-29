/**
 * Messaging inside SolfaScores (owner's request, 29 November 2026: "most of the communication would be inside the app…
 * even sending voice messages and sending someone singing their part and posting it inside the app"; the owner chose a
 * group chat, part chats and direct messages; text, voice messages, singing your part, photos, replies and reactions;
 * notifications; and everyone posting, with leaders able to keep the group chat to leaders).
 *
 * A choir's chats, by id: 'g:<group>' its group chat, everyone active in it; 'p:<group>:<part>' a part's chat, that
 * part's members and the group's leaders; 'd:<group>:<a>:<b>' two of its members (ids in order). A chat's row is made
 * the first time it's opened. Leaders delete any message in the group and part chats; anyone their own.
 */
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { membershipOf, newId, nowIso, type Membership } from './access';
import { getSong } from './songs';

export type ChatKind = 'group' | 'part' | 'direct';
export type MessageKind = 'text' | 'voice' | 'singing' | 'photo';

/** The reactions people can choose. */
export const REACTIONS = ['👍', '❤️', '😂', '🙏', '👏', '🎶'] as const;
/** The longest a message's text can be. */
export const TEXT_LENGTH = 4000;
/** The longest a voice message or a recording of someone singing can be. */
export const RECORDING_MS = 5 * 60 * 1000;
/** Messages a page. */
export const PAGE = 50;

export interface ParsedChat {
  id: string;
  kind: ChatKind;
  groupId: string;
  part: string | null;
  users: [string, string] | null;
}

/** What a chat id says it is; null for one that isn't a chat id. */
export function parseChatId(id: string): ParsedChat | null {
  const [kind, groupId, ...rest] = id.split(':');
  if (!groupId) return null;
  if (kind === 'g' && rest.length === 0) return { id, kind: 'group', groupId, part: null, users: null };
  // A part's name may itself hold a ':' ("Soprano: 1st"); group ids never do.
  if (kind === 'p' && rest.length >= 1 && rest.join(':')) return { id, kind: 'part', groupId, part: rest.join(':'), users: null };
  if (kind === 'd' && rest.length === 2 && rest[0] && rest[1] && rest[0] < rest[1]) return { id, kind: 'direct', groupId, part: null, users: [rest[0], rest[1]] };
  return null;
}

export const groupChatId = (groupId: string) => `g:${groupId}`;
export const partChatId = (groupId: string, part: string) => `p:${groupId}:${part}`;
export const directChatId = (groupId: string, a: string, b: string) => (a < b ? `d:${groupId}:${a}:${b}` : `d:${groupId}:${b}:${a}`);

const isLeader = (m: Membership) => m.role === 'leader';
const leads = (m: Membership) => m.role === 'leader' || m.role === 'part_leader';

/** You in a chat: your membership of its group, after checking the chat is yours; its row is made if it's new. */
export async function openChat(db: D1Database, me: string, chatId: string): Promise<{ chat: ParsedChat; me: Membership }> {
  const chat = parseChatId(chatId);
  if (!chat) throw notFound('That chat doesn’t exist.');
  const m = await membershipOf(db, chat.groupId, me);
  if (!m || m.status !== 'active') throw forbidden('You’re not in this group.');
  if (chat.kind === 'part' && m.part !== chat.part && !isLeader(m)) throw forbidden('This chat is for another part.');
  if (chat.kind === 'direct') {
    if (!chat.users!.includes(me)) throw forbidden('This chat is between two other people.');
    const other = chat.users![0] === me ? chat.users![1] : chat.users![0];
    const them = await membershipOf(db, chat.groupId, other);
    if (!them || them.status !== 'active') throw notFound('They’re not in this group any more.');
  }
  await db
    .prepare('insert or ignore into chats (id, group_id, kind, part, user_a, user_b) values (?, ?, ?, ?, ?, ?)')
    .bind(chat.id, chat.groupId, chat.kind, chat.part, chat.users?.[0] ?? null, chat.users?.[1] ?? null)
    .run();
  return { chat, me: m };
}

/** Everyone a chat's messages go to (you included). */
export async function chatPeople(db: D1Database, chat: ParsedChat): Promise<string[]> {
  if (chat.kind === 'direct') return [...chat.users!];
  const { results } = await db
    .prepare(
      chat.kind === 'group'
        ? `select user_id from memberships where group_id = ? and status = 'active'`
        : `select user_id from memberships where group_id = ? and status = 'active' and (part = ? or role = 'leader')`,
    )
    .bind(...(chat.kind === 'group' ? [chat.groupId] : [chat.groupId, chat.part]))
    .all<{ user_id: string }>();
  return results.map((r) => r.user_id);
}

/* ---------- The list of chats ---------- */

export interface ChatSummary {
  id: string;
  kind: ChatKind;
  /** "St. Mary's Choir", "Sopranos" (the part as written), or the other person's name. */
  name: string;
  part: string | null;
  /** A direct chat's other person. */
  other: { id: string; name: string; avatar_key: string | null; part: string | null } | null;
  leaders_only: boolean;
  last: { sender_name: string | null; kind: MessageKind; body: string; created_at: string; deleted: boolean; mine: boolean } | null;
  unread: number;
  /** Unread messages that mention you (the chat shows "@"). */
  mentioned: number;
}

/** A group's chats for you: its group chat, your part's (a leader, every part's), and your direct chats with messages. */
export async function listChats(db: D1Database, me: string, groupId: string): Promise<ChatSummary[]> {
  const m = await membershipOf(db, groupId, me);
  if (!m || m.status !== 'active') throw forbidden('You’re not in this group.');
  const group = await db.prepare('select name, type from groups where id = ?').bind(groupId).first<{ name: string; type: string }>();
  if (!group || group.type === 'personal') throw badRequest('Your own space has no chats.');
  const parts = isLeader(m)
    ? (await db.prepare(`select distinct part from memberships where group_id = ? and status = 'active' and part is not null order by part`).bind(groupId).all<{ part: string }>()).results.map((r) => r.part)
    : m.part
      ? [m.part]
      : [];
  const ids = [groupChatId(groupId), ...parts.map((p) => partChatId(groupId, p))];
  // Rows for the group and part chats, so each has its settings and a place to count from.
  await db.batch(ids.map((id) => {
    const c = parseChatId(id)!;
    return db.prepare('insert or ignore into chats (id, group_id, kind, part) values (?, ?, ?, ?)').bind(id, groupId, c.kind, c.part);
  }));
  const { results } = await db
    .prepare(
      `select c.id, c.kind, c.part, c.leaders_only, c.user_a, c.user_b, c.last_message_at,
         (select count(*) from messages x where x.chat_id = c.id and x.deleted_at is null and coalesce(x.sender_id, '') <> ?1
            and x.created_at > max(coalesce((select read_at from chat_reads r where r.chat_id = c.id and r.user_id = ?1), ''), ?3)) as unread,
         (select count(*) from messages x join message_mentions mm on mm.message_id = x.id and mm.user_id = ?1
          where x.chat_id = c.id and x.deleted_at is null
            and x.created_at > max(coalesce((select read_at from chat_reads r where r.chat_id = c.id and r.user_id = ?1), ''), ?3)) as mentioned
       from chats c
       where c.group_id = ?2 and (c.id in (${ids.map((_, i) => `?${i + 4}`).join(', ')})
         or (c.kind = 'direct' and (c.user_a = ?1 or c.user_b = ?1) and c.last_message_at is not null and ${OTHER_ACTIVE}))`,
    )
    .bind(me, groupId, m.joined_at, ...ids)
    .all<{ id: string; kind: ChatKind; part: string | null; leaders_only: number; user_a: string | null; user_b: string | null; last_message_at: string | null; unread: number; mentioned: number }>();
  // Each chat's last message, and each direct chat's other person.
  const lasts = new Map<string, ChatSummary['last']>();
  const others = new Map<string, ChatSummary['other']>();
  const otherIds = results.flatMap((r) => (r.kind === 'direct' ? [r.user_a === me ? r.user_b! : r.user_a!] : []));
  const [lastRows, people] = await Promise.all([
    results.length
      ? db
          .prepare(
            `select m.chat_id, m.kind, m.body, m.created_at, m.deleted_at, m.sender_id, p.display_name as sender_name from messages m
             left join profiles p on p.id = m.sender_id
             where m.chat_id in (select value from json_each(?))
               and m.created_at = (select max(created_at) from messages y where y.chat_id = m.chat_id)`,
          )
          .bind(JSON.stringify(results.map((r) => r.id)))
          .all<{ chat_id: string; kind: MessageKind; body: string; created_at: string; deleted_at: string | null; sender_id: string | null; sender_name: string | null }>()
      : Promise.resolve({ results: [] }),
    otherIds.length
      ? db
          .prepare(
            `select p.id, p.display_name, p.avatar_key, m.part from profiles p left join memberships m on m.user_id = p.id and m.group_id = ?
             where p.id in (select value from json_each(?))`,
          )
          .bind(groupId, JSON.stringify(otherIds))
          .all<{ id: string; display_name: string; avatar_key: string | null; part: string | null }>()
      : Promise.resolve({ results: [] }),
  ]);
  for (const l of lastRows.results) {
    lasts.set(l.chat_id, { sender_name: l.sender_name, kind: l.kind, body: l.deleted_at ? '' : l.body, created_at: l.created_at, deleted: !!l.deleted_at, mine: l.sender_id === me });
  }
  for (const p of people.results) others.set(p.id, { id: p.id, name: p.display_name, avatar_key: p.avatar_key, part: p.part });
  const order = (c: ChatSummary) => (c.kind === 'group' ? 0 : c.kind === 'part' ? 1 : 2);
  return results
    .map((r): ChatSummary => {
      const other = r.kind === 'direct' ? (others.get(r.user_a === me ? r.user_b! : r.user_a!) ?? null) : null;
      return {
        id: r.id,
        kind: r.kind,
        name: r.kind === 'group' ? group.name : r.kind === 'part' ? r.part! : (other?.name ?? 'Someone who left'),
        part: r.part,
        other,
        leaders_only: r.leaders_only === 1,
        last: lasts.get(r.id) ?? null,
        unread: r.unread,
        mentioned: r.mentioned,
      };
    })
    .sort((a, b) => order(a) - order(b) || (b.last?.created_at ?? '').localeCompare(a.last?.created_at ?? '') || a.name.localeCompare(b.name));
}

/** A direct chat's other person is still in its group (as SQL on `c`, with ?1 you). */
const OTHER_ACTIVE = `exists (select 1 from memberships o where o.group_id = c.group_id and o.status = 'active'
  and o.user_id = case when c.user_a = ?1 then c.user_b else c.user_a end)`;
/**
 * The chats whose messages count for you (as SQL on `c`, with `m` your membership and ?1 you): the group chat; your
 * part's (a leader, every part someone's in); your direct chats with someone still in the group.
 */
const COUNTED = `(c.kind = 'group'
  or (c.kind = 'part' and (c.part = m.part or (m.role = 'leader' and exists (select 1 from memberships pm where pm.group_id = c.group_id and pm.part = c.part and pm.status = 'active'))))
  or (c.kind = 'direct' and (c.user_a = ?1 or c.user_b = ?1) and ${OTHER_ACTIVE}))`;
/** Unread: after you last read the chat, and never before you joined (?1 you, `m` your membership). */
const UNREAD = `x.created_at > max(coalesce((select read_at from chat_reads r where r.chat_id = c.id and r.user_id = ?1), ''), m.joined_at)`;

/** Unread messages in all your groups' chats (the Chats tab's badge), and the newest one's chat. */
export async function unreadTotal(db: D1Database, me: string): Promise<number> {
  const row = await db
    .prepare(
      `select count(*) as n from messages x join chats c on c.id = x.chat_id
       join memberships m on m.group_id = c.group_id and m.user_id = ?1 and m.status = 'active'
       where x.deleted_at is null and coalesce(x.sender_id, '') <> ?1
         and ${UNREAD} and ${COUNTED}`,
    )
    .bind(me)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/* ---------- Messages ---------- */

export interface Message {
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
  /** When it was last edited, or null. */
  edited_at: string | null;
  deleted: boolean;
  /** The phone's own id for it, when it was written offline. */
  client_id: string | null;
}

type MessageRow = Omit<Message, 'reply' | 'reactions' | 'deleted' | 'mentions'> & {
  deleted_at: string | null;
  reply_to: string | null;
  reply_sender: string | null;
  reply_kind: MessageKind | null;
  reply_body: string | null;
  reply_deleted: string | null;
};

const SELECT_MESSAGES = `select m.id, m.chat_id, m.sender_id, p.display_name as sender_name, p.avatar_key as sender_avatar, m.kind, m.body,
  m.media_key, m.media_type, m.duration_ms, m.width, m.height, m.song_id, m.song_title, m.part, m.created_at, m.deleted_at, m.edited_at, m.client_id,
  m.reply_to, rp.display_name as reply_sender, r.kind as reply_kind, r.body as reply_body, r.deleted_at as reply_deleted
  from messages m left join profiles p on p.id = m.sender_id
  left join messages r on r.id = m.reply_to left join profiles rp on rp.id = r.sender_id`;

async function withReactions(db: D1Database, me: string, rows: MessageRow[]): Promise<Message[]> {
  const ids = rows.map((r) => r.id);
  const mentions = ids.length
    ? (
        await db
          .prepare(
            `select mm.message_id, mm.user_id, p.display_name from message_mentions mm join profiles p on p.id = mm.user_id
             where mm.message_id in (${ids.map(() => '?').join(', ')})`,
          )
          .bind(...ids)
          .all<{ message_id: string; user_id: string; display_name: string }>()
      ).results
    : [];
  const reactions = ids.length
    ? (
        await db
          .prepare(
            `select x.message_id, x.emoji, x.user_id, p.display_name from message_reactions x left join profiles p on p.id = x.user_id
             where x.message_id in (${ids.map(() => '?').join(', ')}) order by x.created_at`,
          )
          .bind(...ids)
          .all<{ message_id: string; emoji: string; user_id: string; display_name: string | null }>()
      ).results
    : [];
  return rows.map((r) => {
    const mine = reactions.filter((x) => x.message_id === r.id);
    const byEmoji = new Map<string, Message['reactions'][number]>();
    for (const x of mine) {
      const e = byEmoji.get(x.emoji) ?? { emoji: x.emoji, count: 0, mine: false, names: [] };
      e.count += 1;
      e.mine ||= x.user_id === me;
      if (x.display_name) e.names.push(x.display_name);
      byEmoji.set(x.emoji, e);
    }
    const deleted = !!r.deleted_at;
    return {
      id: r.id,
      chat_id: r.chat_id,
      sender_id: r.sender_id,
      sender_name: r.sender_name,
      sender_avatar: r.sender_avatar,
      kind: r.kind,
      body: deleted ? '' : r.body,
      media_key: deleted ? null : r.media_key,
      media_type: deleted ? null : r.media_type,
      duration_ms: r.duration_ms,
      width: r.width,
      height: r.height,
      song_id: deleted ? null : r.song_id,
      song_title: deleted ? null : r.song_title,
      part: r.part,
      reply: r.reply_to && r.reply_kind ? { id: r.reply_to, sender_name: r.reply_sender, kind: r.reply_kind, body: r.reply_deleted ? '' : (r.reply_body ?? ''), deleted: !!r.reply_deleted } : null,
      reactions: [...byEmoji.values()],
      mentions: deleted ? [] : mentions.filter((x) => x.message_id === r.id).map((x) => ({ id: x.user_id, name: x.display_name })),
      created_at: r.created_at,
      edited_at: deleted ? null : r.edited_at,
      deleted,
      client_id: r.client_id,
    };
  });
}

/** A chat's messages, newest first: before a message's time (older ones), or after one (newer), else the newest. */
export async function listMessages(db: D1Database, me: string, chatId: string, at: { before?: string; after?: string } = {}): Promise<Message[]> {
  await openChat(db, me, chatId);
  const where = at.before ? 'and m.created_at < ?' : at.after ? 'and m.created_at > ?' : '';
  // After a time: the next 50 from it (the app asks again while it gets 50), not the newest 50, which would skip some.
  const order = at.after ? 'asc' : 'desc';
  const { results } = await db
    .prepare(`${SELECT_MESSAGES} where m.chat_id = ? ${where} order by m.created_at ${order}, m.id ${order} limit ${PAGE}`)
    .bind(chatId, ...(at.before ? [at.before] : at.after ? [at.after] : []))
    .all<MessageRow>();
  return withReactions(db, me, at.after ? results.reverse() : results);
}

export async function getMessage(db: D1Database, me: string, messageId: string): Promise<Message> {
  const row = await db.prepare(`${SELECT_MESSAGES} where m.id = ?`).bind(messageId).first<MessageRow>();
  if (!row) throw notFound('That message doesn’t exist.');
  await openChat(db, me, row.chat_id);
  return (await withReactions(db, me, [row]))[0];
}

export interface NewMessage {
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

/** The mentions to keep: people in the chat, not you, at most 50. */
function mentionsIn(people: string[], me: string, mentions: unknown): string[] {
  if (!Array.isArray(mentions)) return [];
  return [...new Set(mentions.filter((m): m is string => typeof m === 'string' && m !== me && people.includes(m)))].slice(0, 50);
}

/** A chat's files: a recording or a photo, by type, with its file's ending. */
export const CHAT_MEDIA_TYPES: Record<string, string> = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/mpeg': 'mp3',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** A photo's width or height, as the app measured it: a whole number of pixels, or none. */
const size = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(1, Math.min(10_000, Math.round(n))) : null);

/** Where a chat's files go in the abu-chat bucket: under the chat, so a file is only ever served to its chat. */
export const mediaPrefix = (chatId: string) => `chats/${chatId}/`;

/** Sends a message; returns it and who it goes to (for the live connection and notifications). */
export async function sendMessage(db: D1Database, me: string, chatId: string, input: NewMessage): Promise<{ message: Message; people: string[]; groupId: string; mentioned: string[]; again: boolean }> {
  const { chat, me: m } = await openChat(db, me, chatId);
  const clientId = typeof input.client_id === 'string' && /^[\w-]{8,64}$/.test(input.client_id) ? input.client_id : null;
  if (clientId) {
    const sent = await db.prepare('select id from messages where sender_id = ? and client_id = ?').bind(me, clientId).first<{ id: string }>();
    if (sent) return { message: await getMessage(db, me, sent.id), people: await chatPeople(db, chat), groupId: chat.groupId, mentioned: [], again: true };
  }
  if (chat.kind === 'group') {
    const row = await db.prepare('select leaders_only from chats where id = ?').bind(chatId).first<{ leaders_only: number }>();
    if (row?.leaders_only === 1 && !leads(m)) throw forbidden('Only leaders can post in the group chat now. Write in your part’s chat, or to a leader.');
  }
  const kind: MessageKind = input.kind ?? 'text';
  if (!['text', 'voice', 'singing', 'photo'].includes(kind)) throw badRequest('That isn’t a kind of message SolfaScores sends.');
  const body = (input.body ?? '').trim();
  if (body.length > TEXT_LENGTH) throw badRequest(`A message can be up to ${TEXT_LENGTH} characters.`);
  if (kind === 'text' && !body) throw badRequest('Write something first.');
  let media: { key: string; type: string } | null = null;
  if (kind !== 'text') {
    const file = input.media_key?.startsWith(mediaPrefix(chatId)) ? input.media_key.slice(mediaPrefix(chatId).length) : '';
    const type = (input.media_type ?? '').split(';')[0].trim().toLowerCase();
    const audio = kind === 'voice' || kind === 'singing';
    if (!/^[0-9a-f-]{36}\.(webm|ogg|m4a|aac|mp3|jpg|png|webp)$/.test(file) || !(type in CHAT_MEDIA_TYPES) || audio !== type.startsWith('audio/')) {
      throw badRequest('The recording or picture didn’t arrive. Try again.');
    }
    media = { key: input.media_key!, type };
  }
  if ((kind === 'voice' || kind === 'singing') && !(input.duration_ms && input.duration_ms > 0 && input.duration_ms <= RECORDING_MS + 2000)) {
    throw badRequest('A recording can be up to 5 minutes.');
  }
  let song: { id: string; title: string } | null = null;
  if (kind === 'singing') {
    if (!input.song_id) throw badRequest('Choose the song you sang.');
    const s = await getSong(db, input.song_id, me);
    song = { id: s.id, title: s.title };
  }
  if (input.reply_to) {
    const r = await db.prepare('select chat_id from messages where id = ?').bind(input.reply_to).first<{ chat_id: string }>();
    if (r?.chat_id !== chatId) throw badRequest('You can only reply to a message in the same chat.');
  }
  const id = newId();
  const now = nowIso();
  const people = await chatPeople(db, chat);
  const mentioned = mentionsIn(people, me, input.mentions);
  try {
    await db.batch([
    db
      .prepare(
        `insert into messages (id, chat_id, sender_id, kind, body, media_key, media_type, duration_ms, width, height, song_id, song_title, part, reply_to, created_at, client_id)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        chatId,
        me,
        kind,
        body,
        media?.key ?? null,
        media?.type ?? null,
        kind === 'voice' || kind === 'singing' ? Math.round(input.duration_ms!) : null,
        kind === 'photo' ? size(input.width) : null,
        kind === 'photo' ? size(input.height) : null,
        song?.id ?? null,
        song?.title ?? null,
        kind === 'singing' ? ((typeof input.part === 'string' ? input.part.trim().slice(0, 12) : '') || m.part || null) : null,
        input.reply_to ?? null,
        now,
        clientId,
      ),
    ...mentioned.map((u) => db.prepare('insert into message_mentions (message_id, user_id) values (?, ?)').bind(id, u)),
    db.prepare('update chats set last_message_at = ? where id = ?').bind(now, chatId),
    db.prepare('insert into chat_reads (chat_id, user_id, read_at) values (?, ?, ?) on conflict do update set read_at = excluded.read_at').bind(chatId, me, now),
  ]);
  } catch (e) {
    // The same message sent twice at once (an outbox in two tabs): the first is kept, and this one answered with it.
    const why = String((e as Error).message ?? e);
    if (clientId && why.includes('client_id')) {
      const sent = await db.prepare('select id from messages where sender_id = ? and client_id = ?').bind(me, clientId).first<{ id: string }>();
      if (sent) return { message: await getMessage(db, me, sent.id), people, groupId: chat.groupId, mentioned: [], again: true };
    }
    if (why.includes('media_key')) throw conflict('That recording or picture is already in a message.');
    throw e;
  }
  return { message: await getMessage(db, me, id), people, groupId: chat.groupId, mentioned, again: false };
}

/**
 * Edits your own message's words (a text, or a photo's or a recording's words), and who it mentions; it then says
 * "Edited". A deleted message can't be.
 */
export async function editMessage(db: D1Database, me: string, messageId: string, input: { body?: unknown; mentions?: unknown }): Promise<{ message: Message; people: string[]; groupId: string; mentioned: string[] }> {
  const row = await db.prepare('select chat_id, sender_id, kind, body, deleted_at from messages where id = ?').bind(messageId).first<{ chat_id: string; sender_id: string | null; kind: MessageKind; body: string; deleted_at: string | null }>();
  if (!row) throw notFound('That message doesn’t exist.');
  const { chat } = await openChat(db, me, row.chat_id);
  if (row.sender_id !== me) throw forbidden('You can only edit your own messages.');
  if (row.deleted_at) throw badRequest('That message was deleted.');
  const body = (typeof input.body === 'string' ? input.body : '').trim();
  if (body.length > TEXT_LENGTH) throw badRequest(`A message can be up to ${TEXT_LENGTH} characters.`);
  if (row.kind === 'text' && !body) throw badRequest('Write something, or delete the message.');
  const people = await chatPeople(db, chat);
  const mentioned = mentionsIn(people, me, input.mentions);
  const before = new Set(((await db.prepare('select user_id from message_mentions where message_id = ?').bind(messageId).all<{ user_id: string }>()).results).map((r) => r.user_id));
  await db.batch([
    db.prepare('update messages set body = ?, edited_at = ? where id = ?').bind(body, nowIso(), messageId),
    db.prepare('delete from message_mentions where message_id = ?').bind(messageId),
    ...mentioned.map((u) => db.prepare('insert into message_mentions (message_id, user_id) values (?, ?)').bind(messageId, u)),
  ]);
  // Only those newly mentioned are told again.
  return { message: await getMessage(db, me, messageId), people, groupId: chat.groupId, mentioned: mentioned.filter((u) => !before.has(u)) };
}

/** Your reaction to a message (one of REACTIONS), or none. */
export async function react(db: D1Database, me: string, messageId: string, emoji: string | null): Promise<{ chatId: string; people: string[]; groupId: string }> {
  const msg = await getMessage(db, me, messageId);
  if (msg.deleted) throw badRequest('That message was deleted.');
  if (emoji !== null && !(REACTIONS as readonly string[]).includes(emoji)) throw badRequest('Choose one of the reactions.');
  if (emoji === null) await db.prepare('delete from message_reactions where message_id = ? and user_id = ?').bind(messageId, me).run();
  else
    await db
      .prepare('insert into message_reactions (message_id, user_id, emoji) values (?, ?, ?) on conflict do update set emoji = excluded.emoji, created_at = excluded.created_at')
      .bind(messageId, me, emoji)
      .run();
  const chat = parseChatId(msg.chat_id)!;
  return { chatId: msg.chat_id, people: await chatPeople(db, chat), groupId: chat.groupId };
}

/**
 * Deletes a message: yours, or as a leader any in the group's group and part chats (not others' direct chats). It
 * keeps its place, saying it was deleted; its file goes (the caller deletes it from R2: `media_key`).
 */
export async function deleteMessage(db: D1Database, me: string, messageId: string): Promise<{ chatId: string; media_key: string | null; people: string[]; groupId: string }> {
  const row = await db.prepare('select chat_id, sender_id, media_key, deleted_at from messages where id = ?').bind(messageId).first<{ chat_id: string; sender_id: string | null; media_key: string | null; deleted_at: string | null }>();
  if (!row) throw notFound('That message doesn’t exist.');
  const { chat, me: m } = await openChat(db, me, row.chat_id);
  if (row.sender_id !== me && !(isLeader(m) && chat.kind !== 'direct')) throw forbidden('You can delete your own messages; leaders can delete any in the group’s chats.');
  if (!row.deleted_at) {
    await db.batch([
      db.prepare(`update messages set deleted_at = ?, body = '', media_key = null, song_id = null where id = ?`).bind(nowIso(), messageId),
      db.prepare('delete from message_reactions where message_id = ?').bind(messageId),
    ]);
  }
  return { chatId: row.chat_id, media_key: row.deleted_at ? null : row.media_key, people: await chatPeople(db, chat), groupId: chat.groupId };
}

/** Read up to now: the chat's unread count goes back to nothing. */
export async function markRead(db: D1Database, me: string, chatId: string): Promise<void> {
  await openChat(db, me, chatId);
  await db.prepare('insert into chat_reads (chat_id, user_id, read_at) values (?, ?, ?) on conflict do update set read_at = excluded.read_at').bind(chatId, me, nowIso()).run();
}

/** The group chat for leaders only, or for everyone again: a leader's choice. */
export async function setLeadersOnly(db: D1Database, me: string, chatId: string, on: boolean): Promise<{ people: string[]; groupId: string }> {
  const { chat, me: m } = await openChat(db, me, chatId);
  if (chat.kind !== 'group') throw badRequest('Only the group chat can be kept to leaders.');
  if (!isLeader(m)) throw forbidden('Only a leader can change who posts in the group chat.');
  await db.prepare('update chats set leaders_only = ? where id = ?').bind(on ? 1 : 0, chatId).run();
  return { people: await chatPeople(db, chat), groupId: chat.groupId };
}

/** One chat's details: its name, who's in it, whether only leaders post, and whether you may. */
export async function chatDetails(db: D1Database, me: string, chatId: string) {
  const { chat, me: m } = await openChat(db, me, chatId);
  const row = await db.prepare('select c.leaders_only, g.name from chats c join groups g on g.id = c.group_id where c.id = ?').bind(chatId).first<{ leaders_only: number; name: string }>();
  const people = await chatPeople(db, chat);
  const names = people.length
    ? (
        await db
          .prepare(
            `select p.id, p.display_name as name, p.avatar_key, ms.part, ms.role from profiles p left join memberships ms on ms.user_id = p.id and ms.group_id = ?
             where p.id in (select value from json_each(?)) order by p.display_name collate nocase`,
          )
          .bind(chat.groupId, JSON.stringify(people))
          .all<{ id: string; name: string; avatar_key: string | null; part: string | null; role: string | null }>()
      ).results
    : [];
  const other = chat.kind === 'direct' ? names.find((n) => n.id !== me) : undefined;
  const leadersOnly = row?.leaders_only === 1;
  return {
    id: chat.id,
    kind: chat.kind,
    group_id: chat.groupId,
    group_name: row?.name ?? '',
    name: chat.kind === 'group' ? (row?.name ?? '') : chat.kind === 'part' ? chat.part! : (other?.name ?? 'Someone who left'),
    part: chat.part,
    people: names,
    leaders_only: leadersOnly,
    can_post: !(chat.kind === 'group' && leadersOnly && !leads(m)),
    can_moderate: isLeader(m) && chat.kind !== 'direct',
    my_part: m.part,
  };
}

/** What's newest and unread, for a notification: the chat, who and what (a phone shows it when a push arrives). */
export async function latestUnread(db: D1Database, me: string): Promise<{ count: number; chat_id: string | null; title: string; body: string }> {
  const count = await unreadTotal(db, me);
  if (!count) return { count: 0, chat_id: null, title: 'SolfaScores', body: 'You’re up to date.' };
  const row = await db
    .prepare(
      `select x.id, x.chat_id, x.kind, x.body, x.song_title, p.display_name as sender, c.kind as chat_kind, c.part, g.name as group_name from messages x
       join chats c on c.id = x.chat_id join groups g on g.id = c.group_id
       join memberships m on m.group_id = c.group_id and m.user_id = ?1 and m.status = 'active'
       left join profiles p on p.id = x.sender_id
       where x.deleted_at is null and coalesce(x.sender_id, '') <> ?1
         and ${UNREAD} and ${COUNTED}
       order by x.created_at desc limit 1`,
    )
    .bind(me)
    .first<{ id: string; chat_id: string; kind: MessageKind; body: string; song_title: string | null; sender: string | null; chat_kind: ChatKind; part: string | null; group_name: string }>();
  if (!row) return { count, chat_id: null, title: 'SolfaScores', body: `${count} new messages` };
  const what =
    row.kind === 'voice' ? '🎤 Voice message' : row.kind === 'singing' ? `🎶 Sang ${row.song_title ?? 'a song'}` : row.kind === 'photo' ? `📷 Photo${row.body ? `: ${row.body}` : ''}` : row.body;
  const title = row.chat_kind === 'direct' ? (row.sender ?? 'SolfaScores') : `${row.chat_kind === 'part' ? `${row.part} · ` : ''}${row.group_name}`;
  const mentionsMe = !!(await db.prepare('select 1 from message_mentions where message_id = ? and user_id = ?').bind(row.id, me).first());
  const body = `${row.chat_kind === 'direct' ? '' : `${row.sender ?? 'Someone'}${mentionsMe ? ' mentioned you' : ''}: `}${what}`.slice(0, 180);
  return { count, chat_id: row.chat_id, title, body: count > 1 ? `${body} (${count} new)` : body };
}
