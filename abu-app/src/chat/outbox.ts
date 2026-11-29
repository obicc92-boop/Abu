/**
 * Messages waiting to be sent (owner's request, 29 November 2026: voice messages and photos "don't work offline").
 * Everything written in a chat goes here first, shows in the chat at once ("Waiting to send"), and is sent in order
 * as soon as there's a connection: now, when the phone comes back online, when the live connection returns, and every
 * 20 seconds while anything waits. A recording or photo is kept on the phone until it's uploaded. Each has its own id
 * (`client_id`), so a send whose answer was lost and is made again is kept once. A refusal (not a lost connection:
 * the group chat kept to leaders, say) stays, with why, to try again or throw away.
 */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { api, ApiError, type ChatMessage, type NewChatMessage } from '@/api/client';

import { outboxStore } from './outbox-store';

export interface PendingMessage {
  client_id: string;
  chat_id: string;
  input: NewChatMessage;
  /** It has a recording or photo, kept under its id until uploaded; `media_key` once it is. */
  has_file: boolean;
  media_key?: string;
  /** Who it replies to, as shown. */
  reply?: ChatMessage['reply'];
  /** The song sung, as shown while it waits. */
  song_title?: string;
  created_at: string;
  /** Why it wasn't sent, when the server said no. */
  error?: string;
}

type Listener = () => void;
const listeners = new Set<Listener>();
let list: PendingMessage[] = [];
let loaded: Promise<void> | null = null;
const sentHandlers = new Set<(m: ChatMessage, clientId: string) => void>();

const load = () =>
  (loaded ??= outboxStore.load().then((l) => {
    list = l;
    listeners.forEach((f) => f());
  }));
const save = async () => {
  listeners.forEach((f) => f());
  await outboxStore.save(list);
};

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

/** Puts a message in line to send, with its recording or photo; it's sent at once if there's a connection. */
export async function queueMessage(chatId: string, input: NewChatMessage, file?: { blob: Blob; uri?: string }, reply?: ChatMessage['reply'], songTitle?: string): Promise<PendingMessage> {
  await load();
  const p: PendingMessage = { client_id: newId(), chat_id: chatId, input, has_file: !!file, reply: reply ?? null, created_at: new Date().toISOString(), ...(songTitle ? { song_title: songTitle } : {}) };
  if (file) await outboxStore.putFile(p.client_id, file.blob, file.uri);
  list = [...list, p];
  await save();
  void flush();
  return p;
}

/** Forgets every waiting message (signing out: they mustn't be sent as someone else). */
export async function clearOutbox(): Promise<void> {
  await load();
  // One being sent now finishes first; nothing after it goes.
  cleared += 1;
  await flushing?.catch(() => {});
  for (const p of list) if (p.has_file) await outboxStore.removeFile(p.client_id).catch(() => {});
  list = [];
  await save();
}

/** Throws a waiting message away. */
export async function dropMessage(clientId: string): Promise<void> {
  await load();
  const p = list.find((x) => x.client_id === clientId);
  list = list.filter((x) => x.client_id !== clientId);
  if (p?.has_file) await outboxStore.removeFile(clientId).catch(() => {});
  await save();
}

/** Tries a refused message again. */
export async function retryMessage(clientId: string): Promise<void> {
  await load();
  list = list.map((x) => (x.client_id === clientId ? { ...x, error: undefined } : x));
  await save();
  void flush();
}

let flushing: Promise<void> | null = null;
/** Asked to send again while sending (a message written meanwhile): another round once this one's done. */
let again = false;
/** Counts sign-outs: a round started before one stops. */
let cleared = 0;

/** Sends what's waiting, in order; stops at a lost connection, and keeps a refused message with why. */
export function flush(): Promise<void> {
  if (flushing) {
    again = true;
    return flushing;
  }
  return (flushing = (async () => {
    const round = cleared;
    const waiting = (id: string) => cleared === round && list.some((x) => x.client_id === id);
    try {
      await load();
      do {
        again = false;
        for (const p of [...list]) {
          if (p.error || !waiting(p.client_id)) continue;
          try {
            let key = p.media_key;
            if (p.has_file && !key) {
              const blob = await outboxStore.getFile(p.client_id);
              if (!blob) throw new ApiError(400, 'The recording or photo was lost before it was sent.');
              key = (await api.uploadChatMedia(p.chat_id, blob, p.input.media_type ?? blob.type)).key;
              if (!waiting(p.client_id)) continue;
              list = list.map((x) => (x.client_id === p.client_id ? { ...x, media_key: key } : x));
              await save();
            }
            // "Don't send" tapped while its file went up.
            if (!waiting(p.client_id)) continue;
            const message = await api.sendMessage(p.chat_id, { ...p.input, ...(key ? { media_key: key } : {}), client_id: p.client_id });
            // The message shows in the chat before the waiting one goes, so nothing blinks.
            sentHandlers.forEach((f) => f(message, p.client_id));
            list = list.filter((x) => x.client_id !== p.client_id);
            if (p.has_file) await outboxStore.removeFile(p.client_id).catch(() => {});
            await save();
          } catch (e) {
            const status = e instanceof ApiError ? e.status : 0;
            // No connection (or the server down for a moment): everything waits, in order.
            if (status === 0 || status >= 500) return;
            if (!waiting(p.client_id)) continue;
            list = list.map((x) => (x.client_id === p.client_id ? { ...x, error: e instanceof Error ? e.message : 'It wasn’t sent.' } : x));
            await save();
          }
        }
      } while (again && cleared === round);
    } finally {
      flushing = null;
    }
  })());
}

const subscribe = (f: Listener) => {
  listeners.add(f);
  void load();
  return () => {
    listeners.delete(f);
  };
};
const snapshot = () => list;

/**
 * A chat's messages waiting to be sent, oldest first, kept up to date. Through useSyncExternalStore: the list lives
 * outside React, and the React Compiler would otherwise keep the first answer (it takes module variables as fixed).
 */
export function usePending(chatId: string): PendingMessage[] {
  const all = useSyncExternalStore(subscribe, snapshot, snapshot);
  return useMemo(() => all.filter((p) => p.chat_id === chatId), [all, chatId]);
}

/** Calls `handler` with each message as the server takes it (the chat shows it in place of the waiting one). */
export function useSent(handler: (message: ChatMessage, clientId: string) => void) {
  useEffect(() => {
    sentHandlers.add(handler);
    return () => {
      sentHandlers.delete(handler);
    };
  }, [handler]);
}

let running = 0;
let stopRunning: (() => void) | null = null;

/**
 * Starts sending what's waiting, and keeps at it while anything asks (the tabs, and a chat opened straight from a
 * notification): every 20 seconds while something waits, and the moment the phone is back online.
 */
export function startOutbox(): () => void {
  running += 1;
  if (running === 1) {
    void flush();
    const t = setInterval(() => list.length && void flush(), 20_000);
    const online = () => void flush();
    if (Platform.OS === 'web') window.addEventListener('online', online);
    stopRunning = () => {
      clearInterval(t);
      if (Platform.OS === 'web') window.removeEventListener('online', online);
    };
  }
  return () => {
    running -= 1;
    if (running === 0) {
      stopRunning?.();
      stopRunning = null;
    }
  };
}
