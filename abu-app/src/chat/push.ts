/** Notifications on phones' own app come with its builds (Expo's notifications); the web app has them (push.web.ts). */
export type NotificationsState = 'unsupported' | 'needs-install' | 'off' | 'on' | 'blocked';
export const notificationsState = async (): Promise<NotificationsState> => 'unsupported';
export async function turnOnNotifications(): Promise<void> {
  throw new Error('Notifications work in the web app for now.');
}
export async function turnOffNotifications(): Promise<void> {}
export async function refreshSubscription(): Promise<void> {}
