/**
 * The live connection to a group's chats (abu-api/src/live.ts): one WebSocket while the app is open, for the group
 * being looked at. New messages, reactions and deletions come down it at once; screens listen with `useLiveEvents`.
 * It reconnects by itself (sooner when the phone comes back online or the app back into view) and says when it has,
 * so screens fetch what came in while it was away. A ping every 25 s keeps it open through phones' networks.
 */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { API_URL } from '@/api/config';
import { authCookie } from '@/auth/client';

export type LiveEvent =
  | { type: 'message' | 'reaction' | 'deleted' | 'edited'; chat_id: string; message_id: string }
  | { type: 'chat'; chat_id: string }
  /** Connected again after a while away: anything may have changed. */
  | { type: 'reconnected' };

type Listener = (event: LiveEvent) => void;
const listeners = new Set<Listener>();
const emit = (event: LiveEvent) => listeners.forEach((l) => l(event));

let socket: WebSocket | null = null;
let group: string | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let ping: ReturnType<typeof setInterval> | null = null;
let tries = 0;
/** The groups screens want a connection to, newest last: the connection is to the newest. */
const wants: string[] = [];

function url(groupId: string): string {
  const base = Platform.OS === 'web' && !API_URL ? `${location.protocol}//${location.host}` : API_URL;
  return `${base.replace(/^http/, 'ws')}/api/live?group=${encodeURIComponent(groupId)}`;
}

async function open(groupId: string, again: boolean) {
  if (retry) clearTimeout(retry);
  retry = null;
  const headers = Platform.OS === 'web' ? undefined : { Cookie: (await authCookie()) ?? '' };
  if (group !== groupId) return;
  // React Native's WebSocket takes headers (the session cookie); a browser sends its cookies itself.
  const ws: WebSocket = headers ? new (WebSocket as unknown as new (u: string, p?: string[], o?: object) => WebSocket)(url(groupId), undefined, { headers }) : new WebSocket(url(groupId));
  socket = ws;
  ws.onopen = () => {
    tries = 0;
    if (again) emit({ type: 'reconnected' });
    if (ping) clearInterval(ping);
    ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 25_000);
  };
  ws.onmessage = (e) => {
    if (e.data === 'pong') return;
    try {
      emit(JSON.parse(String(e.data)) as LiveEvent);
    } catch {
      // Not ours.
    }
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    if (ping) clearInterval(ping);
    if (!group) return;
    tries += 1;
    retry = setTimeout(() => void open(groupId, true), Math.min(15_000, 1000 * 2 ** Math.min(tries, 4)));
  };
}

function close() {
  group = null;
  if (retry) clearTimeout(retry);
  if (ping) clearInterval(ping);
  retry = null;
  const ws = socket;
  socket = null;
  ws?.close();
}

/** Connects to the newest group wanted (or closes, with none). */
function follow() {
  const next = wants.at(-1) ?? null;
  if (next === group) return;
  close();
  if (!next) return;
  group = next;
  tries = 0;
  void open(next, true);
}

/**
 * Keeps a connection open to `groupId` while mounted: the tabs for the group shown, a chat for its own group (one
 * opened from a notification may be another group's); the newest screen's group is the one connected.
 */
export function useLiveConnection(groupId: string | null) {
  useEffect(() => {
    if (!groupId) return;
    wants.push(groupId);
    follow();
    // Back online, or back in view: connect again at once rather than waiting.
    const now = () => {
      if (group && !socket) void open(group, true);
    };
    if (Platform.OS === 'web') {
      window.addEventListener('online', now);
      document.addEventListener('visibilitychange', now);
    }
    return () => {
      wants.splice(wants.lastIndexOf(groupId), 1);
      if (Platform.OS === 'web') {
        window.removeEventListener('online', now);
        document.removeEventListener('visibilitychange', now);
      }
      follow();
    };
  }, [groupId]);
}

/** Calls `listener` with each live event while mounted. */
export function useLiveEvents(listener: Listener) {
  const ref = useRef(listener);
  useEffect(() => {
    ref.current = listener;
  });
  useEffect(() => {
    const l: Listener = (e) => ref.current(e);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
}

/** Whether the connection is open now (screens poll a little when it isn't). */
export const liveConnected = () => socket?.readyState === 1;
