/**
 * Notifications of new messages (owner's choice, 29 November 2026): the browser subscribes with SolfaScores' key
 * (GET /api/push/key) and the subscription is kept on the server; a push wakes the service worker (public/push-sw.js),
 * which asks what's new and shows it. On an iPhone this works once SolfaScores is added to the Home Screen.
 */
import { api } from '@/api/client';

export type NotificationsState = 'unsupported' | 'needs-install' | 'off' | 'on' | 'blocked';

const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const iPhoneNotInstalled = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) && !(window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone);

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;
}

async function subscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function notificationsState(): Promise<NotificationsState> {
  if (!supported()) return iPhoneNotInstalled() ? 'needs-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && (await subscription()) ? 'on' : 'off';
}

/** Asks for permission (from a tap) and subscribes. Throws with a message to show. */
export async function turnOnNotifications(): Promise<void> {
  if (!supported()) throw new Error(iPhoneNotInstalled() ? 'On an iPhone, add SolfaScores to the Home Screen first (Share, then Add to Home Screen), and turn them on there.' : 'This browser can’t show notifications.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications are off for SolfaScores. Allow them in the browser’s settings for this site.');
  const { key } = await api.pushKey();
  if (!key) throw new Error('Notifications aren’t switched on yet.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with another key (the server's changed) is made again.
  const was = sub?.options.applicationServerKey ? btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : null;
  if (sub && was && was !== key) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  await api.pushSubscribe(sub.endpoint);
}

export async function turnOffNotifications(): Promise<void> {
  const sub = await subscription();
  if (!sub) return;
  await api.pushUnsubscribe(sub.endpoint).catch(() => {});
  await sub.unsubscribe();
}

/** On opening, signed in: this browser's subscription is told to the server again (the account may have changed). */
export async function refreshSubscription(): Promise<void> {
  if (!supported() || Notification.permission !== 'granted') return;
  const sub = await subscription();
  if (sub) await api.pushSubscribe(sub.endpoint).catch(() => {});
}

/** A notification's tap opens its chat in the service worker (public/push-sw.js): nothing to do here. */
export function openNotificationTaps(): () => void {
  return () => {};
}
