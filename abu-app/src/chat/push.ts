/**
 * Notifications of new messages on phones' own app (Android and iOS builds): the phone's permission, an Android
 * channel "Messages", and its Expo push token kept on the server (abu-api/src/push.ts sends through Expo's service,
 * which needs the app's Expo project and, for Android, its Firebase credentials: see abu-app/README.md). A tap opens
 * the chat. Browsers: push.web.ts.
 */
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { api } from '@/api/client';
import { readSetting, writeSetting } from '@/lib/storage';

export type NotificationsState = 'unsupported' | 'needs-install' | 'off' | 'on' | 'blocked';

const TOKEN = 'abu.pushToken';
const projectId = (): string | undefined =>
  (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;

// A message arriving while the app is open still shows, quietly.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export async function notificationsState(): Promise<NotificationsState> {
  if (!projectId()) return 'unsupported';
  const p = await Notifications.getPermissionsAsync();
  if (!p.granted && !p.canAskAgain) return 'blocked';
  return p.granted && readSetting(TOKEN) ? 'on' : 'off';
}

async function token(): Promise<string> {
  const id = projectId();
  if (!id) throw new Error('Notifications need the app’s Expo project set up. They work in the web app meanwhile.');
  if (Platform.OS === 'android') {
    // Importance HIGH (6: AndroidImportance.HIGH, which the linter can't see through the package's re-exports).
    await Notifications.setNotificationChannelAsync('messages', { name: 'Messages', importance: 6 as Notifications.AndroidImportance, sound: 'default' });
  }
  return (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
}

/** Asks for permission (from a tap) and keeps this phone's token on the server. Throws with a message to show. */
export async function turnOnNotifications(): Promise<void> {
  const p = await Notifications.requestPermissionsAsync();
  if (!p.granted) throw new Error('Notifications are off for SolfaScores. Turn them on in your phone’s settings.');
  const t = await token();
  await api.pushSubscribeExpo(t);
  writeSetting(TOKEN, t);
}

export async function turnOffNotifications(): Promise<void> {
  const t = readSetting(TOKEN);
  if (t) await api.pushUnsubscribeExpo(t).catch(() => {});
  writeSetting(TOKEN, null);
}

/** On opening, signed in: the phone's token is told to the server again (the account may have changed). */
export async function refreshSubscription(): Promise<void> {
  try {
    if (!projectId() || !(await Notifications.getPermissionsAsync()).granted) return;
    const t = await token();
    await api.pushSubscribeExpo(t);
    writeSetting(TOKEN, t);
  } catch {
    // Not now.
  }
}

/** A notification tapped (or the one that opened the app): its chat. Returns the listener's removal. */
/** The notification tapped last that was opened. */
const TAPPED_KEY = 'abu.notification-tapped';

export function openNotificationTaps(): () => void {
  const go = (r: Notifications.NotificationResponse | null) => {
    if (!r) return;
    // The last tap is still there each time the app starts: each one opens its chat once.
    const id = `${r.notification.request.identifier}:${r.notification.date}`;
    if (readSetting(TAPPED_KEY) === id) return;
    writeSetting(TAPPED_KEY, id);
    const url = (r.notification.request.content.data as { url?: string } | undefined)?.url;
    if (typeof url === 'string' && url.startsWith('/')) router.push(url as never);
  };
  void Notifications.getLastNotificationResponseAsync().then(go);
  const sub = Notifications.addNotificationResponseReceivedListener(go);
  return () => sub.remove();
}
