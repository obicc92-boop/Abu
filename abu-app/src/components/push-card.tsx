/**
 * Turning on notifications (src/chat/push.ts): new messages, and what's under the bell (a leader's notice, a song
 * change), even when SolfaScores is closed. Shown until they're on, at the top of the chats and of the bell's page.
 */
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { notificationsState, turnOnNotifications, type NotificationsState } from '@/chat/push';
import { makeStyles } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

import { Body, Button, Card, ErrorText } from './ui';

/** Turning on notifications, once: at the top of the chats and of the bell's page. */
export function PushCard() {
  const styles = useStyles();
  const [state, setState] = useState<NotificationsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void notificationsState().then(setState);
  }, []);
  if (!state || state === 'on' || state === 'unsupported') return null;
  return (
    <Card tone="sand">
      <Text style={styles.cardTitle}>Know when someone writes</Text>
      {state === 'needs-install' ? (
        <Body muted>On an iPhone, notifications come once SolfaScores is on your Home Screen: tap Share, then “Add to Home Screen”, and open it from there.</Body>
      ) : state === 'blocked' ? (
        <Body muted>Notifications are blocked for SolfaScores. Allow them in your browser’s settings for this site (the padlock by the address).</Body>
      ) : (
        <>
          <Body muted>Get a notification for new messages and notices, even when SolfaScores is closed.</Body>
          <Button
            small
            label="Turn on notifications"
            busy={busy}
            onPress={() => {
              setBusy(true);
              setError(null);
              void turnOnNotifications()
                .then(() => setState('on'))
                .catch((e: unknown) => setError(e instanceof Error ? e.message : 'They didn’t turn on.'))
                .finally(() => setBusy(false));
            }}
            style={{ alignSelf: 'flex-start' }}
          />
        </>
      )}
      {error ? <ErrorText message={error} /> : null}
    </Card>
  );
}


const useStyles = makeStyles((colors) => ({
  cardTitle: { fontFamily: fonts.heavy, fontSize: 15.5, color: colors.ink },
}));
