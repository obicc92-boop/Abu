/**
 * The live connection to a group's chats (abu-api/src/live.ts): one WebSocket while the app is open, for the group
 * being looked at. New messages, reactions and deletions come down it at once; screens listen with `useLiveEvents`.
 * It reconnects by itself (sooner when the phone comes back online or the app back into view) and says when it has,
 * so screens fetch what came in while it was away. A ping every 25 s keeps it open through phones' networks, and a
 * connection with no answer for a minute (a network that dropped it without saying) is opened again. While the app is
 * out of sight (another app, the screen off) it's closed: the Worker notifies only those with no connection open, so
 * messages that come meanwhile are notified, and it opens again as the app comes back.
 */
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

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
/** Out of sight: no connection until the app is back in view. */
let hidden = false;
/** When the connection last said anything (a pong or an event). */
let heard = 0;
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
    heard = Date.now();
    if (again) emit({ type: 'reconnected' });
    if (ping) clearInterval(ping);
    ping = setInterval(() => {
      if (socket !== ws) return;
      // No pong to the last two pings: the network dropped it without saying. Start again.
      if (Date.now() - heard > 60_000) {
        socket = null;
        if (ping) clearInterval(ping);
        ws.close();
        if (group && !hidden) void open(group, true);
        return;
      }
      if (ws.readyState === 1) ws.send('ping');
    }, 25_000);
  };
  ws.onmessage = (e) => {
    heard = Date.now();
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
    if (!group || hidden) return;
    tries += 1;
    retry = setTimeout(() => void open(groupId, true), Math.min(15_000, 1000 * 2 ** Math.min(tries, 4)));
  };
}

/** Closes the connection, keeping which group it's for (`group = null` first to forget that too). */
function drop() {
  if (retry) clearTimeout(retry);
  if (ping) clearInterval(ping);
  retry = null;
  const ws = socket;
  socket = null;
  ws?.close();
}

/** Out of sight or back in view. */
function setHidden(now: boolean) {
  if (now === hidden) return;
  hidden = now;
  if (now) drop();
  else if (group && !socket) void open(group, true);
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
  if (!hidden) void open(next, true);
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
    // Back online: connect again at once rather than waiting. Out of sight: closed; back in view: opened.
    const online = () => {
      if (group && !socket && !hidden) void open(group, true);
    };
    const seen = () => setHidden(document.visibilityState === 'hidden');
    const app = Platform.OS === 'web' ? null : AppState.addEventListener('change', (state) => setHidden(state !== 'active'));
    if (Platform.OS === 'web') {
      window.addEventListener('online', online);
      document.addEventListener('visibilitychange', seen);
      seen();
    }
    return () => {
      wants.splice(wants.lastIndexOf(groupId), 1);
      if (Platform.OS === 'web') {
        window.removeEventListener('online', online);
        document.removeEventListener('visibilitychange', seen);
      }
      app?.remove();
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

/** Whether the app is in view (a chat isn't marked read while nobody's looking). */
export const appInView = () => !hidden && (Platform.OS !== 'web' || document.visibilityState !== 'hidden');
